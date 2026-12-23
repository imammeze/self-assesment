"use server";

import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import {
  canUserBeAuditorForUnit,
  expandDescendantUnitIds,
  getCurrentUser,
} from "@/lib/rbac";
import { recordAuditLog } from "@/modules/audit-log";
import { deleteUnreferencedStorageKeys } from "@/modules/evidence";
import { summarizePeriodDeletionImpact } from "./delete-guard";
import { toDateStringUtc, validateAutoCloseEndDate } from "./lifecycle";
import { loadAssessmentUsageCounts } from "./queries";
import {
  buildPeriodSnapshotPlan,
  makeAssessmentSnapshotKey,
  type PeriodSnapshotPlan,
} from "./snapshot";
import { syncExpiredOpenPeriods } from "./sync";
import {
  assessmentIdSchema,
  assignAssessmentSchema,
  createPeriodSchema,
  periodIdSchema,
  reopenPeriodSchema,
  updatePeriodSchema,
} from "./schema";

async function requireAdminSession() {
  const user = await getCurrentUser();
  if (!user || !user.isAdmin) return null;
  return user;
}

export async function createPeriodAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = createPeriodSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian periode tidak valid.");
  }

  const duplicate = await db.period.findUnique({
    where: { name: parsed.data.name },
  });
  if (duplicate) {
    return fail(`Nama periode '${parsed.data.name}' sudah digunakan.`);
  }

  const created = await db.$transaction(async (tx) => {
    const period = await tx.period.create({
      data: {
        name: parsed.data.name,
        year: parsed.data.year,
        startDate: new Date(`${parsed.data.startDate}T00:00:00.000Z`),
        endDate: new Date(`${parsed.data.endDate}T00:00:00.000Z`),
        status: "DRAFT",
        autoCloseOnEndDate: parsed.data.autoCloseOnEndDate,
        createdById: admin.id,
        standards: {
          create: parsed.data.standardIds.map((standardId) => ({
            standardId,
          })),
        },
      },
    });

    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "PERIOD_CREATED",
      entityType: "Period",
      entityId: period.id,
      summary: `Membuat periode '${period.name}' (${parsed.data.standardIds.length} standar ISO${parsed.data.autoCloseOnEndDate ? ", tutup otomatis aktif" : ""})`,
    });

    return period;
  });

  revalidatePath("/admin/periods");
  return ok({ id: created.id });
}

const SNAPSHOT_BATCH_SIZE = 500;

async function insertInChunks<T>(
  items: T[],
  insertFn: (batch: T[]) => Promise<unknown>
) {
  for (let offset = 0; offset < items.length; offset += SNAPSHOT_BATCH_SIZE) {
    await insertFn(items.slice(offset, offset + SNAPSHOT_BATCH_SIZE));
  }
}

async function loadSnapshotSources(standardIds: string[]) {
  const [auditableUnits, liveQuestions] = await Promise.all([
    db.orgUnit.findMany({
      where: { isActive: true, isAuditable: true },
      orderBy: [{ type: "asc" }, { code: "asc" }],
      select: { id: true },
    }),
    db.question.findMany({
      where: {
        standardId: { in: standardIds },
        status: "ACTIVE",
        category: { status: "ACTIVE" },
        clause: { status: "ACTIVE" },
      },
      orderBy: [
        { category: { sortOrder: "asc" } },
        { clause: { sortOrder: "asc" } },
        { sortOrder: "asc" },
        { createdAt: "asc" },
      ],
      include: {
        category: { select: { code: true, name: true, sortOrder: true } },
        clause: { select: { code: true, title: true, sortOrder: true } },
        options: {
          where: { status: "ACTIVE" },
          orderBy: [{ sortOrder: "asc" }, { score: "asc" }],
        },
        targets: { select: { orgUnitId: true } },
      },
    }),
  ]);

  return { auditableUnits, liveQuestions };
}

async function insertSnapshotPlanChunks(
  tx: Prisma.TransactionClient,
  plan: PeriodSnapshotPlan
) {
  await insertInChunks(plan.assessments, (batch) =>
    tx.assessment.createMany({ data: batch })
  );
  await insertInChunks(plan.questions, (batch) =>
    tx.assessmentQuestion.createMany({ data: batch })
  );
  await insertInChunks(plan.options, (batch) =>
    tx.assessmentQuestionOption.createMany({ data: batch })
  );
}

// PRD 6.2 & AGENTS.md 5.3: Membuka periode menyalin snapshot pertanyaan, bobot, dan opsi ke assessment_questions.
export async function openPeriodAction(
  input: unknown
): Promise<ActionResult<{ assessmentsCreated: number; questionsSnapshotted: number }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = periodIdSchema.safeParse(input);
  if (!parsed.success) return fail("ID periode tidak valid.");

  const period = await db.period.findUnique({
    where: { id: parsed.data.periodId },
    include: {
      standards: { include: { standard: true } },
    },
  });

  if (!period) return fail("Periode tidak ditemukan.");
  if (period.status !== "DRAFT") {
    return fail("Hanya periode berstatus Draf yang dapat dibuka.");
  }

  const endDateError = validateAutoCloseEndDate({
    autoCloseOnEndDate: period.autoCloseOnEndDate,
    endDate: period.endDate,
  });
  if (endDateError) {
    return fail(endDateError);
  }

  const standardIds = period.standards.map((ps) => ps.standardId);
  const { auditableUnits, liveQuestions } = await loadSnapshotSources(standardIds);

  if (auditableUnits.length === 0) {
    return fail(
      "Belum ada unit auditee aktif. Tambahkan struktur organisasi dan tandai Divisi atau Departemen sebagai unit auditee sebelum membuka periode."
    );
  }

  if (liveQuestions.length === 0) {
    return fail(
      "Belum ada pertanyaan aktif pada standar ISO yang dipilih. Tambahkan atau impor pertanyaan sebelum membuka periode."
    );
  }

  const plan = buildPeriodSnapshotPlan({
    periodId: period.id,
    adminId: admin.id,
    standardIds,
    auditableUnitIds: auditableUnits.map((u) => u.id),
    liveQuestions,
    generateId: randomUUID,
  });

  if (plan.assessments.length === 0) {
    return fail(
      "Tidak ada pertanyaan aktif yang cocok dengan unit auditee aktif. Periksa target unit pada Bank Pertanyaan."
    );
  }

  try {
    const summary = await db.$transaction(
      async (tx) => {
        await insertSnapshotPlanChunks(tx, plan);

        const assessmentsCreated = plan.assessments.length;
        const questionsSnapshotted = plan.questions.length;

        await tx.period.update({
          where: { id: period.id },
          data: {
            status: "OPEN",
            openedAt: new Date(),
          },
        });

        await recordAuditLog(tx, {
          actorId: admin.id,
          actorEmail: admin.email,
          action: "PERIOD_OPENED",
          entityType: "Period",
          entityId: period.id,
          summary: `Membuka periode '${period.name}' dengan snapshot ${assessmentsCreated} assessment dan ${questionsSnapshotted} butir pertanyaan`,
          metadata: { assessmentsCreated, questionsSnapshotted },
        });

        return { assessmentsCreated, questionsSnapshotted };
      },
      // Beri ruang waktu lebih longgar untuk jaringan DB cloud selain batching createMany.
      { maxWait: 10_000, timeout: 60_000 }
    );

    revalidatePath("/admin/periods");
    revalidatePath("/dashboard");
    return ok(summary);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2028") {
        return fail(
          "Waktu penyimpanan snapshot periode habis sebelum selesai. Silakan coba lagi."
        );
      }
      if (err.code === "P2002") {
        return fail(
          "Periode kemungkinan sudah dibuka pada permintaan lain. Muat ulang halaman untuk memeriksa status terbaru."
        );
      }
    }
    return fail("Gagal membuka periode dan menyalin snapshot. Silakan coba lagi.");
  }
}

export async function supplementPeriodSnapshotAction(
  input: unknown
): Promise<ActionResult<{ assessmentsCreated: number; questionsSnapshotted: number }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = periodIdSchema.safeParse(input);
  if (!parsed.success) return fail("ID periode tidak valid.");

  await syncExpiredOpenPeriods(parsed.data.periodId);

  const period = await db.period.findUnique({
    where: { id: parsed.data.periodId },
    include: {
      standards: { select: { standardId: true } },
      assessments: { select: { standardId: true, orgUnitId: true } },
    },
  });

  if (!period) return fail("Periode tidak ditemukan.");
  if (period.status !== "OPEN") {
    return fail(
      "Snapshot susulan hanya dapat dijalankan pada periode berstatus Dibuka."
    );
  }

  const standardIds = period.standards.map((ps) => ps.standardId);
  const { auditableUnits, liveQuestions } = await loadSnapshotSources(standardIds);

  if (auditableUnits.length === 0) {
    return fail(
      "Belum ada unit auditee aktif. Pastikan Divisi atau Departemen ditandai sebagai unit auditee."
    );
  }

  if (liveQuestions.length === 0) {
    return fail(
      "Belum ada pertanyaan aktif pada standar ISO periode ini. Tambahkan atau impor pertanyaan terlebih dahulu."
    );
  }

  const existingKeys = new Set(
    period.assessments.map((a) =>
      makeAssessmentSnapshotKey(a.standardId, a.orgUnitId)
    )
  );

  const plan = buildPeriodSnapshotPlan({
    periodId: period.id,
    adminId: admin.id,
    standardIds,
    auditableUnitIds: auditableUnits.map((u) => u.id),
    liveQuestions,
    existingAssessmentKeys: existingKeys,
    generateId: randomUUID,
  });

  if (plan.assessments.length === 0) {
    return ok({ assessmentsCreated: 0, questionsSnapshotted: 0 });
  }

  try {
    const summary = await db.$transaction(
      async (tx) => {
        await insertSnapshotPlanChunks(tx, plan);

        const assessmentsCreated = plan.assessments.length;
        const questionsSnapshotted = plan.questions.length;

        await recordAuditLog(tx, {
          actorId: admin.id,
          actorEmail: admin.email,
          action: "PERIOD_SNAPSHOT_SUPPLEMENTED",
          entityType: "Period",
          entityId: period.id,
          summary: `Menambahkan snapshot susulan pada periode '${period.name}': ${assessmentsCreated} assessment dan ${questionsSnapshotted} butir pertanyaan`,
          metadata: { assessmentsCreated, questionsSnapshotted },
        });

        return { assessmentsCreated, questionsSnapshotted };
      },
      { maxWait: 10_000, timeout: 60_000 }
    );

    revalidatePath("/admin/periods");
    revalidatePath("/dashboard");
    revalidatePath("/review");
    return ok(summary);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2028") {
        return fail(
          "Waktu penyimpanan snapshot susulan habis sebelum selesai. Silakan coba lagi."
        );
      }
      if (err.code === "P2002") {
        return fail(
          "Sebagian lembar assessment baru sudah dibuat pada permintaan lain. Muat ulang halaman untuk memeriksa status terbaru."
        );
      }
    }
    return fail("Gagal menjalankan snapshot susulan. Silakan coba lagi.");
  }
}

export async function updatePeriodAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = updatePeriodSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian periode tidak valid.");
  }

  await syncExpiredOpenPeriods(parsed.data.periodId);

  const existing = await db.period.findUnique({
    where: { id: parsed.data.periodId },
  });
  if (!existing) return fail("Periode tidak ditemukan.");

  const duplicate = await db.period.findFirst({
    where: {
      name: parsed.data.name,
      id: { not: existing.id },
    },
    select: { id: true },
  });
  if (duplicate) {
    return fail(`Nama periode '${parsed.data.name}' sudah digunakan.`);
  }

  if (existing.status === "OPEN") {
    const endDateError = validateAutoCloseEndDate({
      autoCloseOnEndDate: parsed.data.autoCloseOnEndDate,
      endDate: parsed.data.endDate,
    });
    if (endDateError) {
      return fail(endDateError);
    }
  }

  await db.$transaction(async (tx) => {
    await tx.period.update({
      where: { id: existing.id },
      data: {
        name: parsed.data.name,
        year: parsed.data.year,
        startDate: new Date(`${parsed.data.startDate}T00:00:00.000Z`),
        endDate: new Date(`${parsed.data.endDate}T00:00:00.000Z`),
        autoCloseOnEndDate: parsed.data.autoCloseOnEndDate,
      },
    });

    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "PERIOD_UPDATED",
      entityType: "Period",
      entityId: existing.id,
      summary: `Memperbarui periode '${parsed.data.name}' (${parsed.data.startDate} s.d. ${parsed.data.endDate}, tutup otomatis: ${parsed.data.autoCloseOnEndDate ? "aktif" : "nonaktif"})`,
      metadata: {
        startDate: parsed.data.startDate,
        endDate: parsed.data.endDate,
        autoCloseOnEndDate: parsed.data.autoCloseOnEndDate,
      },
    });
  });

  revalidatePath("/admin/periods");
  revalidatePath("/dashboard");
  revalidatePath("/review");
  revalidatePath("/findings");
  return ok({ id: existing.id });
}

export async function closePeriodAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = periodIdSchema.safeParse(input);
  if (!parsed.success) return fail("ID periode tidak valid.");

  await syncExpiredOpenPeriods(parsed.data.periodId);

  const period = await db.period.findUnique({
    where: { id: parsed.data.periodId },
  });
  if (!period) return fail("Periode tidak ditemukan.");
  if (period.status !== "OPEN") {
    return fail("Hanya periode berstatus Dibuka yang dapat ditutup.");
  }

  await db.$transaction(async (tx) => {
    await tx.period.update({
      where: { id: period.id },
      data: {
        status: "CLOSED",
        closedAt: new Date(),
      },
    });

    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "PERIOD_CLOSED",
      entityType: "Period",
      entityId: period.id,
      summary: `Menutup periode '${period.name}'`,
    });
  });

  revalidatePath("/admin/periods");
  revalidatePath("/dashboard");
  revalidatePath("/review");
  revalidatePath("/findings");
  return ok({ id: period.id });
}

export async function reopenPeriodAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = reopenPeriodSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian buka kembali tidak valid.");
  }

  await syncExpiredOpenPeriods(parsed.data.periodId);

  const period = await db.period.findUnique({
    where: { id: parsed.data.periodId },
  });
  if (!period) return fail("Periode tidak ditemukan.");
  if (period.status !== "CLOSED") {
    return fail("Hanya periode berstatus Ditutup yang dapat dibuka kembali.");
  }

  const startDateStr = toDateStringUtc(period.startDate);
  if (parsed.data.endDate < startDateStr) {
    return fail("Tanggal selesai baru tidak boleh lebih awal dari tanggal mulai.");
  }

  const endDateError = validateAutoCloseEndDate({
    autoCloseOnEndDate: period.autoCloseOnEndDate,
    endDate: parsed.data.endDate,
  });
  if (endDateError) {
    return fail(endDateError);
  }

  const previousEndDateStr = toDateStringUtc(period.endDate);

  await db.$transaction(async (tx) => {
    await tx.period.update({
      where: { id: period.id },
      data: {
        status: "OPEN",
        endDate: new Date(`${parsed.data.endDate}T00:00:00.000Z`),
        closedAt: null,
      },
    });

    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "PERIOD_REOPENED",
      entityType: "Period",
      entityId: period.id,
      summary: `Membuka kembali periode '${period.name}' (tanggal selesai: ${previousEndDateStr} menjadi ${parsed.data.endDate})`,
      metadata: {
        previousEndDate: previousEndDateStr,
        newEndDate: parsed.data.endDate,
      },
    });
  });

  revalidatePath("/admin/periods");
  revalidatePath("/dashboard");
  revalidatePath("/review");
  revalidatePath("/findings");
  return ok({ id: period.id });
}

export async function assignAssessmentMetaAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = assignAssessmentSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Data penugasan tidak valid.");
  }

  const data = parsed.data;
  const primaryId = data.primaryAuditorId || null;
  const secondaryId = data.secondaryAuditorId || null;

  if (primaryId && secondaryId && primaryId === secondaryId) {
    return fail("Auditor 1 dan Auditor 2 tidak boleh orang yang sama.");
  }

  const assessment = await db.assessment.findUnique({
    where: { id: data.assessmentId },
    include: {
      standard: { select: { id: true, code: true } },
      orgUnit: { select: { id: true, code: true } },
    },
  });
  if (!assessment) return fail("Assessment tidak ditemukan.");

  const auditorIds = [primaryId, secondaryId].filter((id): id is string =>
    Boolean(id)
  );

  if (auditorIds.length > 0) {
    const [candidates, allUnits] = await Promise.all([
      db.user.findMany({
        where: { id: { in: auditorIds }, isActive: true },
        include: {
          orgUnits: { select: { orgUnitId: true } },
          competencies: { select: { standardId: true } },
        },
      }),
      db.orgUnit.findMany({ select: { id: true, parentId: true } }),
    ]);

    for (const candidateId of auditorIds) {
      const candidate = candidates.find((u) => u.id === candidateId);
      if (!candidate) {
        return fail("Salah satu auditor yang dipilih tidak ditemukan atau nonaktif.");
      }

      const hasCompetency = candidate.competencies.some(
        (c) => c.standardId === assessment.standardId
      );
      if (!hasCompetency) {
        return fail(
          `${candidate.name} tidak memiliki kompetensi untuk standar ${assessment.standard.code}.`
        );
      }

      // PRD K9: Auditor tidak boleh menilai unit kerja (atau unit turunannya) tempat ia terdaftar sebagai Auditee.
      const blockedUnitIds = expandDescendantUnitIds(
        candidate.orgUnits.map((d) => d.orgUnitId),
        allUnits
      );
      if (!canUserBeAuditorForUnit(blockedUnitIds, assessment.orgUnitId)) {
        return fail(
          `${candidate.name} terdaftar sebagai Auditee unit ${assessment.orgUnit.code} atau unit induknya sehingga tidak boleh ditugaskan sebagai Auditor unit ini.`
        );
      }
    }
  }

  await db.$transaction(async (tx) => {
    await tx.assessment.update({
      where: { id: assessment.id },
      data: {
        leadAuditeeName: data.leadAuditeeName || null,
        auditDate: data.auditDate
          ? new Date(`${data.auditDate}T00:00:00.000Z`)
          : null,
        auditTimeSlot: data.auditTimeSlot || null,
        location: data.location || null,
        room: data.room || null,
      },
    });

    await tx.assessmentAuditor.deleteMany({
      where: { assessmentId: assessment.id },
    });

    const slots: Array<{ userId: string; slot: "PRIMARY" | "SECONDARY" }> = [];
    if (primaryId) slots.push({ userId: primaryId, slot: "PRIMARY" });
    if (secondaryId) slots.push({ userId: secondaryId, slot: "SECONDARY" });

    if (slots.length > 0) {
      await tx.assessmentAuditor.createMany({
        data: slots.map((s) => ({
          assessmentId: assessment.id,
          userId: s.userId,
          slot: s.slot,
          createdById: admin.id,
        })),
      });
    }

    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "ASSESSMENT_ASSIGNMENT_UPDATED",
      entityType: "Assessment",
      entityId: assessment.id,
      summary: `Memperbarui penugasan auditor & jadwal untuk ${assessment.standard.code} - ${assessment.orgUnit.code}`,
      metadata: { primaryId, secondaryId, auditDate: data.auditDate ?? null },
    });
  });

  revalidatePath("/admin/periods");
  revalidatePath(`/assessments/${assessment.id}`);
  revalidatePath("/review");
  revalidatePath("/dashboard");
  return ok({ id: assessment.id });
}

async function collectEvidenceStorageKeys(
  assessmentIds: string[]
): Promise<string[]> {
  if (assessmentIds.length === 0) return [];
  const rows = await db.evidence.findMany({
    where: {
      storageKey: { not: null },
      OR: [
        { answer: { assessmentQuestion: { assessmentId: { in: assessmentIds } } } },
        {
          finding: {
            answer: { assessmentQuestion: { assessmentId: { in: assessmentIds } } },
          },
        },
      ],
    },
    select: { storageKey: true },
  });
  return Array.from(
    new Set(rows.map((r) => r.storageKey).filter((k): k is string => Boolean(k)))
  );
}

export async function deleteAssessmentAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = assessmentIdSchema.safeParse(input);
  if (!parsed.success) return fail("ID assessment tidak valid.");

  const assessment = await db.assessment.findUnique({
    where: { id: parsed.data.assessmentId },
    include: {
      period: { select: { name: true } },
      standard: { select: { code: true } },
      orgUnit: { select: { code: true, name: true } },
    },
  });
  if (!assessment) return fail("Assessment tidak ditemukan.");

  const [usageMap, storageKeys] = await Promise.all([
    loadAssessmentUsageCounts([assessment.id]),
    collectEvidenceStorageKeys([assessment.id]),
  ]);
  const usage = usageMap.get(assessment.id) ?? {
    answersCount: 0,
    evidencesCount: 0,
    findingsCount: 0,
  };

  await db.$transaction(async (tx) => {
    if (usage.answersCount > 0) {
      await tx.answer.deleteMany({
        where: { assessmentQuestion: { assessmentId: assessment.id } },
      });
    }
    await tx.assessment.delete({ where: { id: assessment.id } });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "ASSESSMENT_DELETED",
      entityType: "Assessment",
      entityId: assessment.id,
      summary: `Menghapus penugasan assessment ${assessment.standard.code} - ${assessment.orgUnit.code} pada periode '${assessment.period.name}' (${usage.answersCount} jawaban, ${usage.evidencesCount} evidence, ${usage.findingsCount} temuan)`,
      metadata: {
        answersCount: usage.answersCount,
        evidencesCount: usage.evidencesCount,
        findingsCount: usage.findingsCount,
      },
    });
  });

  await deleteUnreferencedStorageKeys(storageKeys);

  revalidatePath("/admin/periods");
  revalidatePath(`/assessments/${assessment.id}`);
  revalidatePath("/review");
  revalidatePath("/dashboard");
  revalidatePath("/findings");
  return ok({ id: assessment.id });
}

export async function deletePeriodAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = periodIdSchema.safeParse(input);
  if (!parsed.success) return fail("ID periode tidak valid.");

  const period = await db.period.findUnique({
    where: { id: parsed.data.periodId },
    include: {
      assessments: { select: { id: true, status: true } },
    },
  });
  if (!period) return fail("Periode tidak ditemukan.");

  const assessmentIds = period.assessments.map((a) => a.id);
  const [usageMap, storageKeys] = await Promise.all([
    loadAssessmentUsageCounts(assessmentIds),
    collectEvidenceStorageKeys(assessmentIds),
  ]);

  const impact = summarizePeriodDeletionImpact(
    period.assessments.map((a) => {
      const usage = usageMap.get(a.id) ?? {
        answersCount: 0,
        evidencesCount: 0,
        findingsCount: 0,
      };
      return { status: a.status, ...usage };
    })
  );

  await db.$transaction(async (tx) => {
    if (assessmentIds.length > 0) {
      if (impact.answersCount > 0) {
        await tx.answer.deleteMany({
          where: { assessmentQuestion: { assessmentId: { in: assessmentIds } } },
        });
      }
      await tx.assessment.deleteMany({ where: { periodId: period.id } });
    }
    await tx.period.delete({ where: { id: period.id } });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "PERIOD_DELETED",
      entityType: "Period",
      entityId: period.id,
      summary: `Menghapus periode '${period.name}' (${impact.assessmentsCount} assessment, ${impact.answersCount} jawaban, ${impact.evidencesCount} evidence, ${impact.findingsCount} temuan)`,
      metadata: {
        assessmentsCount: impact.assessmentsCount,
        answersCount: impact.answersCount,
        evidencesCount: impact.evidencesCount,
        findingsCount: impact.findingsCount,
      },
    });
  });

  await deleteUnreferencedStorageKeys(storageKeys);

  revalidatePath("/admin/periods");
  revalidatePath("/review");
  revalidatePath("/dashboard");
  revalidatePath("/findings");
  return ok({ id: period.id });
}

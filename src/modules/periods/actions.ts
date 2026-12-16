"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import {
  canUserBeAuditorForUnit,
  expandDescendantUnitIds,
  getCurrentUser,
} from "@/lib/rbac";
import { recordAuditLog } from "@/modules/audit-log";
import {
  getAssessmentDeleteBlockReason,
  getPeriodDeleteBlockReason,
} from "./delete-guard";
import { loadAssessmentUsageCounts } from "./queries";
import {
  assessmentIdSchema,
  assignAssessmentSchema,
  createPeriodSchema,
  periodIdSchema,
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
      summary: `Membuat periode '${period.name}' (${parsed.data.standardIds.length} standar ISO)`,
    });

    return period;
  });

  revalidatePath("/admin/periods");
  return ok({ id: created.id });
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

  const auditableUnits = await db.orgUnit.findMany({
    where: { isActive: true, isAuditable: true },
    orderBy: [{ type: "asc" }, { code: "asc" }],
  });
  if (auditableUnits.length === 0) {
    return fail(
      "Belum ada unit auditee aktif. Tambahkan struktur organisasi dan tandai Divisi atau Departemen sebagai unit auditee sebelum membuka periode."
    );
  }

  const standardIds = period.standards.map((ps) => ps.standardId);
  const liveQuestions = await db.question.findMany({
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
  });

  if (liveQuestions.length === 0) {
    return fail(
      "Belum ada pertanyaan aktif pada standar ISO yang dipilih. Tambahkan atau impor pertanyaan sebelum membuka periode."
    );
  }

  const summary = await db.$transaction(async (tx) => {
    let assessmentsCreated = 0;
    let questionsSnapshotted = 0;

    for (const ps of period.standards) {
      const stdQuestions = liveQuestions.filter(
        (q) => q.standardId === ps.standardId
      );

      for (const unit of auditableUnits) {
        const unitQuestions = stdQuestions.filter(
          (q) =>
            q.allUnits ||
            q.targets.some((t) => t.orgUnitId === unit.id)
        );

        if (unitQuestions.length === 0) {
          continue;
        }

        const assessment = await tx.assessment.create({
          data: {
            periodId: period.id,
            standardId: ps.standardId,
            orgUnitId: unit.id,
            status: "DRAFT",
            createdById: admin.id,
          },
        });
        assessmentsCreated += 1;

        for (let idx = 0; idx < unitQuestions.length; idx += 1) {
          const q = unitQuestions[idx];
          if (!q) continue;

          await tx.assessmentQuestion.create({
            data: {
              assessmentId: assessment.id,
              sourceQuestionId: q.id,
              categoryCode: q.category.code,
              categoryName: q.category.name,
              categoryOrder: q.category.sortOrder,
              clauseCode: q.clause.code,
              clauseTitle: q.clause.title,
              questionText: q.text,
              evidenceGuidance: q.evidenceGuidance,
              weight: q.weight,
              allowNa: q.allowNa,
              sortOrder: idx + 1,
              options: {
                create: q.options.map((opt) => ({
                  label: opt.label,
                  score: opt.score,
                  sortOrder: opt.sortOrder,
                })),
              },
            },
          });
          questionsSnapshotted += 1;
        }
      }
    }

    if (assessmentsCreated === 0) {
      throw new Error("NO_MATCHING_DEPARTMENT_QUESTIONS");
    }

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
  });

  revalidatePath("/admin/periods");
  revalidatePath("/dashboard");
  return ok(summary);
}

export async function closePeriodAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = periodIdSchema.safeParse(input);
  if (!parsed.success) return fail("ID periode tidak valid.");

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

  const usageMap = await loadAssessmentUsageCounts([assessment.id]);
  const usage = usageMap.get(assessment.id) ?? {
    answersCount: 0,
    evidencesCount: 0,
    findingsCount: 0,
  };

  const blockReason = getAssessmentDeleteBlockReason({
    status: assessment.status,
    ...usage,
  });
  if (blockReason) return fail(blockReason);

  await db.$transaction(async (tx) => {
    await tx.assessment.delete({ where: { id: assessment.id } });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "ASSESSMENT_DELETED",
      entityType: "Assessment",
      entityId: assessment.id,
      summary: `Menghapus penugasan assessment ${assessment.standard.code} - ${assessment.orgUnit.code} pada periode '${assessment.period.name}'`,
    });
  });

  revalidatePath("/admin/periods");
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

  const usageMap = await loadAssessmentUsageCounts(
    period.assessments.map((a) => a.id)
  );

  const blockReason = getPeriodDeleteBlockReason({
    status: period.status,
    assessments: period.assessments.map((a) => {
      const usage = usageMap.get(a.id) ?? {
        answersCount: 0,
        evidencesCount: 0,
        findingsCount: 0,
      };
      return { status: a.status, ...usage };
    }),
  });
  if (blockReason) return fail(blockReason);

  await db.$transaction(async (tx) => {
    if (period.assessments.length > 0) {
      await tx.assessment.deleteMany({ where: { periodId: period.id } });
    }
    await tx.period.delete({ where: { id: period.id } });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "PERIOD_DELETED",
      entityType: "Period",
      entityId: period.id,
      summary: `Menghapus periode '${period.name}' (${period.assessments.length} assessment kosong)`,
    });
  });

  revalidatePath("/admin/periods");
  revalidatePath("/review");
  revalidatePath("/dashboard");
  revalidatePath("/findings");
  return ok({ id: period.id });
}

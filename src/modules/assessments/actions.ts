"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { evaluateAssessmentAccess, getCurrentUser } from "@/lib/rbac";
import { recordAuditLog } from "@/modules/audit-log";
import { syncExpiredOpenPeriods } from "@/modules/periods";
import { sortAssessmentQuestions } from "./clause-sort";
import {
  evaluateAuditeeQuestionCompletion,
  requiresSelfMitigationPlan,
} from "./completion";
import {
  assessmentDecisionSchema,
  reviewAnswerSchema,
  saveAnswerSchema,
  submitAssessmentSchema,
} from "./schema";
import { assertAssessmentTransition } from "./transitions";

function addDaysUtc(dateStr: string, days: number): Date {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

export async function saveAnswerAction(
  input: unknown
): Promise<ActionResult<{ savedAt: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir. Silakan masuk kembali.");

  const parsed = saveAnswerSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian jawaban tidak valid.");
  }

  await syncExpiredOpenPeriods();

  const question = await db.assessmentQuestion.findUnique({
    where: { id: parsed.data.assessmentQuestionId },
    include: {
      options: { select: { id: true } },
      assessment: {
        select: {
          id: true,
          orgUnitId: true,
          status: true,
          period: { select: { status: true } },
          auditors: { select: { userId: true } },
        },
      },
    },
  });

  if (!question) return fail("Pertanyaan tidak ditemukan.");

  const access = evaluateAssessmentAccess(user, {
    id: question.assessment.id,
    orgUnitId: question.assessment.orgUnitId,
    status: question.assessment.status,
    periodStatus: question.assessment.period.status,
    auditorUserIds: question.assessment.auditors.map((a) => a.userId),
  });

  if (!access.canAnswer) {
    return fail(
      "Anda tidak dapat mengubah jawaban assessment ini (sudah dikirim atau di luar wewenang Anda)."
    );
  }

  if (parsed.data.isNa) {
    if (!question.allowNa) {
      return fail("Pertanyaan ini tidak mengizinkan status N/A.");
    }
    if (!parsed.data.naReason || parsed.data.naReason.trim().length < 5) {
      return fail("Alasan N/A wajib diisi (minimal 5 karakter).");
    }
  } else if (parsed.data.selfOptionId) {
    const validOption = question.options.some(
      (o) => o.id === parsed.data.selfOptionId
    );
    if (!validOption) {
      return fail("Pilihan jawaban tidak cocok dengan pertanyaan ini.");
    }
  }

  const savedAt = new Date();
  const requiresNcaPlan =
    !parsed.data.isNa &&
    requiresSelfMitigationPlan(parsed.data.selfFindingStatusCode);
  const selfMitigationPlanValue = requiresNcaPlan
    ? (parsed.data.selfMitigationPlan?.trim() || null)
    : null;
  const selfNcaDateValue =
    requiresNcaPlan && parsed.data.selfNcaDate
      ? new Date(`${parsed.data.selfNcaDate}T00:00:00.000Z`)
      : null;
  const selfDueDateValue =
    requiresNcaPlan && parsed.data.selfDueDate
      ? new Date(`${parsed.data.selfDueDate}T00:00:00.000Z`)
      : null;

  await db.$transaction(async (tx) => {
    await tx.answer.upsert({
      where: { assessmentQuestionId: question.id },
      update: {
        selfOptionId: parsed.data.isNa ? null : (parsed.data.selfOptionId ?? null),
        selfFindingStatusCode: parsed.data.isNa
          ? null
          : (parsed.data.selfFindingStatusCode ?? null),
        selfMitigationPlan: selfMitigationPlanValue,
        selfNcaDate: selfNcaDateValue,
        selfDueDate: selfDueDateValue,
        currentCondition: parsed.data.currentCondition ?? null,
        isNa: parsed.data.isNa,
        naReason: parsed.data.isNa ? (parsed.data.naReason?.trim() ?? null) : null,
        naApproved: parsed.data.isNa ? null : null,
        version: { increment: 1 },
      },
      create: {
        assessmentQuestionId: question.id,
        selfOptionId: parsed.data.isNa ? null : (parsed.data.selfOptionId ?? null),
        selfFindingStatusCode: parsed.data.isNa
          ? null
          : (parsed.data.selfFindingStatusCode ?? null),
        selfMitigationPlan: selfMitigationPlanValue,
        selfNcaDate: selfNcaDateValue,
        selfDueDate: selfDueDateValue,
        currentCondition: parsed.data.currentCondition ?? null,
        isNa: parsed.data.isNa,
        naReason: parsed.data.isNa ? (parsed.data.naReason?.trim() ?? null) : null,
        createdById: user.id,
      },
    });
  });

  revalidatePath(`/assessments/${question.assessment.id}`);
  return ok({ savedAt: savedAt.toISOString() });
}

export async function submitAssessmentAction(
  input: unknown
): Promise<
  ActionResult<{ submittedAt: string }> | {
    ok: false;
    error: string;
    missingClauses?: string[];
  }
> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir.");

  const parsed = submitAssessmentSchema.safeParse(input);
  if (!parsed.success) return fail("ID assessment tidak valid.");

  await syncExpiredOpenPeriods();

  const assessment = await db.assessment.findUnique({
    where: { id: parsed.data.assessmentId },
    include: {
      period: { select: { status: true } },
      auditors: { select: { userId: true } },
      questions: {
        orderBy: [{ categoryOrder: "asc" }, { sortOrder: "asc" }],
        include: {
          answer: {
            include: {
              evidences: { select: { id: true, isRejected: true } },
            },
          },
        },
      },
    },
  });

  if (!assessment) return fail("Assessment tidak ditemukan.");

  const access = evaluateAssessmentAccess(user, {
    id: assessment.id,
    orgUnitId: assessment.orgUnitId,
    status: assessment.status,
    periodStatus: assessment.period.status,
    auditorUserIds: assessment.auditors.map((a) => a.userId),
  });

  if (!access.canSubmit) {
    return fail("Anda tidak berhak mengirim assessment ini.");
  }

  // PRD 6.5: Setiap pertanyaan wajib terjawab, memilih status temuan awal, dan memiliki minimal 1 evidence aktif (kecuali N/A dengan alasan).
  const missingClauses: string[] = [];
  for (const q of sortAssessmentQuestions(assessment.questions)) {
    const ans = q.answer;
    const validEvidenceCount =
      ans?.evidences.filter((e) => !e.isRejected).length ?? 0;

    const comp = evaluateAuditeeQuestionCompletion({
      isNa: ans?.isNa ?? false,
      naReason: ans?.naReason ?? null,
      allowNa: q.allowNa,
      selfOptionId: ans?.selfOptionId ?? null,
      selfFindingStatusCode: ans?.selfFindingStatusCode ?? null,
      selfMitigationPlan: ans?.selfMitigationPlan ?? null,
      selfNcaDate: ans?.selfNcaDate ?? null,
      selfDueDate: ans?.selfDueDate ?? null,
      activeEvidenceCount: validEvidenceCount,
    });

    if (!comp.complete) {
      missingClauses.push(
        `${q.clauseCode} (${comp.missingParts.join(", ")} belum lengkap)`
      );
    }
  }

  if (missingClauses.length > 0) {
    return {
      ok: false,
      error: `Pengiriman diblokir: ${missingClauses.length} butir belum lengkap (${missingClauses.slice(0, 5).join(", ")}${missingClauses.length > 5 ? ", dan lainnya" : ""}).`,
      missingClauses,
    };
  }

  assertAssessmentTransition(assessment.status, "SUBMITTED", "AUDITEE");

  const submittedAt = new Date();
  await db.$transaction(async (tx) => {
    await tx.assessment.update({
      where: { id: assessment.id },
      data: {
        status: "SUBMITTED",
        submittedAt,
      },
    });
    await recordAuditLog(tx, {
      actorId: user.id,
      actorEmail: user.email,
      action: "ASSESSMENT_SUBMITTED",
      entityType: "Assessment",
      entityId: assessment.id,
      summary: `Auditee mengirim assessment (${assessment.questions.length} butir) ke auditor`,
    });
  });

  revalidatePath(`/assessments/${assessment.id}`);
  revalidatePath("/dashboard");
  revalidatePath("/review");
  return ok({ submittedAt: submittedAt.toISOString() });
}

// PRD 6.5 & K7: Auditor meninjau butir jawaban dan menetapkan status temuan secara manual.
export async function reviewAnswerAction(
  input: unknown
): Promise<ActionResult<{ reviewedAt: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir.");

  const parsed = reviewAnswerSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian tinjauan tidak valid.");
  }

  const data = parsed.data;
  await syncExpiredOpenPeriods();

  const question = await db.assessmentQuestion.findUnique({
    where: { id: data.assessmentQuestionId },
    include: {
      options: { select: { id: true, score: true } },
      answer: true,
      assessment: {
        select: {
          id: true,
          orgUnitId: true,
          status: true,
          period: { select: { status: true } },
          auditors: { select: { userId: true } },
        },
      },
    },
  });

  if (!question || !question.answer) {
    return fail("Jawaban auditee untuk pertanyaan ini tidak ditemukan.");
  }

  const access = evaluateAssessmentAccess(user, {
    id: question.assessment.id,
    orgUnitId: question.assessment.orgUnitId,
    status: question.assessment.status,
    periodStatus: question.assessment.period.status,
    auditorUserIds: question.assessment.auditors.map((a) => a.userId),
  });

  if (!access.canReview) {
    return fail(
      "Anda tidak berhak meninjau assessment ini (bukan auditor penugasan atau status bukan untuk ditinjau)."
    );
  }

  if (data.reviewDecision === "SCORE_CHANGED") {
    if (!data.validatedOptionId) {
      return fail("Pilih opsi nilai hasil validasi auditor saat memilih Ubah nilai.");
    }
    if (!question.options.some((o) => o.id === data.validatedOptionId)) {
      return fail("Opsi nilai validasi tidak cocok dengan pertanyaan ini.");
    }
    if (!data.reviewNote || data.reviewNote.trim().length < 5) {
      return fail("Alasan perubahan nilai wajib diisi (minimal 5 karakter).");
    }
  }

  if (data.reviewDecision === "REVISION_REQUESTED") {
    if (!data.reviewNote || data.reviewNote.trim().length < 5) {
      return fail("Catatan perbaikan wajib diisi saat meminta revisi.");
    }
  }

  let statusConfig: {
    id: string;
    code: string;
    point: number;
    requiresNca: boolean;
    requiresReAudit: boolean;
  } | null = null;

  if (data.findingStatusCode) {
    statusConfig = await db.findingStatusConfig.findUnique({
      where: { code: data.findingStatusCode },
      select: {
        id: true,
        code: true,
        point: true,
        requiresNca: true,
        requiresReAudit: true,
      },
    });
    if (!statusConfig) {
      return fail("Konfigurasi status temuan tidak ditemukan.");
    }

    // PRD 6.6: Minor N/C, Major N/C, dan Not Compliance wajib deskripsi temuan, tanggal NCA, dan tenggat.
    if (statusConfig.requiresNca) {
      if (!data.findingDescription || data.findingDescription.trim().length < 5) {
        return fail(
          `Deskripsi temuan wajib diisi untuk status ${statusConfig.code}.`
        );
      }
      if (!data.ncaDate || !data.dueDate) {
        return fail(
          "Tanggal NCA dan Tenggat perbaikan wajib diisi untuk temuan Minor N/C, Major N/C, atau Not Compliance."
        );
      }
      if (data.dueDate < data.ncaDate) {
        return fail("Tenggat perbaikan tidak boleh lebih awal dari Tanggal NCA.");
      }
    }
  }

  const reAuditSetting = await db.appSetting.findUnique({
    where: { key: "findings.majorReAuditDays" },
  });
  const reAuditDays = Math.max(1, Number(reAuditSetting?.value ?? 28) || 28);

  const reviewedAt = new Date();
  const effectiveValidatedOptionId =
    data.reviewDecision === "APPROVED"
      ? question.answer.selfOptionId
      : data.reviewDecision === "SCORE_CHANGED"
        ? (data.validatedOptionId ?? null)
        : null;

  await db.$transaction(async (tx) => {
    // Pindahkan assessment SUBMITTED -> IN_REVIEW otomatis saat butir pertama ditinjau.
    if (question.assessment.status === "SUBMITTED") {
      assertAssessmentTransition("SUBMITTED", "IN_REVIEW", "AUDITOR");
      await tx.assessment.update({
        where: { id: question.assessment.id },
        data: { status: "IN_REVIEW" },
      });
    }

    await tx.answer.update({
      where: { id: question.answer!.id },
      data: {
        reviewDecision: data.reviewDecision,
        validatedOptionId: effectiveValidatedOptionId,
        reviewNote: data.reviewNote?.trim() || null,
        naApproved: question.answer!.isNa ? (data.naApproved ?? null) : null,
        reviewedById: user.id,
        reviewedAt,
      },
    });

    if (statusConfig) {
      const reAuditDate =
        statusConfig.requiresReAudit && data.ncaDate
          ? addDaysUtc(data.ncaDate, reAuditDays)
          : null;

      const followUpStatus = statusConfig.requiresNca ? "OPEN" : "CLOSED";

      await tx.finding.upsert({
        where: { answerId: question.answer!.id },
        update: {
          statusConfigId: statusConfig.id,
          pointSnapshot: statusConfig.point,
          description: data.findingDescription?.trim() || null,
          ncaDate: data.ncaDate
            ? new Date(`${data.ncaDate}T00:00:00.000Z`)
            : null,
          dueDate: data.dueDate
            ? new Date(`${data.dueDate}T00:00:00.000Z`)
            : null,
          reAuditDate,
          followUpStatus,
        },
        create: {
          answerId: question.answer!.id,
          statusConfigId: statusConfig.id,
          pointSnapshot: statusConfig.point,
          description: data.findingDescription?.trim() || null,
          ncaDate: data.ncaDate
            ? new Date(`${data.ncaDate}T00:00:00.000Z`)
            : null,
          dueDate: data.dueDate
            ? new Date(`${data.dueDate}T00:00:00.000Z`)
            : null,
          reAuditDate,
          mitigationPlan:
            statusConfig.requiresNca && question.answer!.selfMitigationPlan
              ? question.answer!.selfMitigationPlan
              : null,
          followUpStatus,
          createdById: user.id,
        },
      });
    }

    await recordAuditLog(tx, {
      actorId: user.id,
      actorEmail: user.email,
      action: "ANSWER_REVIEWED",
      entityType: "Answer",
      entityId: question.answer!.id,
      summary: `Auditor meninjau klausul ${question.clauseCode}: keputusan ${data.reviewDecision}${statusConfig ? `, temuan ${statusConfig.code} (${statusConfig.point})` : ""}`,
    });
  });

  revalidatePath(`/assessments/${question.assessment.id}`);
  revalidatePath("/review");
  revalidatePath("/findings");
  revalidatePath("/dashboard");
  return ok({ reviewedAt: reviewedAt.toISOString() });
}

export async function requestAssessmentRevisionAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir.");

  const parsed = assessmentDecisionSchema.safeParse(input);
  if (!parsed.success) return fail("Input tidak valid.");

  await syncExpiredOpenPeriods();

  const assessment = await db.assessment.findUnique({
    where: { id: parsed.data.assessmentId },
    include: {
      period: { select: { status: true } },
      auditors: { select: { userId: true } },
    },
  });
  if (!assessment) return fail("Assessment tidak ditemukan.");

  const access = evaluateAssessmentAccess(user, {
    id: assessment.id,
    orgUnitId: assessment.orgUnitId,
    status: assessment.status,
    periodStatus: assessment.period.status,
    auditorUserIds: assessment.auditors.map((a) => a.userId),
  });
  if (!access.canReview) {
    return fail("Hanya Auditor penugasan yang dapat mengembalikan assessment untuk revisi.");
  }

  assertAssessmentTransition(assessment.status, "NEEDS_REVISION", "AUDITOR");

  await db.$transaction(async (tx) => {
    await tx.assessment.update({
      where: { id: assessment.id },
      data: { status: "NEEDS_REVISION" },
    });
    await recordAuditLog(tx, {
      actorId: user.id,
      actorEmail: user.email,
      action: "ASSESSMENT_REVISION_REQUESTED",
      entityType: "Assessment",
      entityId: assessment.id,
      summary: `Auditor mengembalikan assessment untuk revisi${parsed.data.note ? `: ${parsed.data.note}` : ""}`,
    });
  });

  revalidatePath(`/assessments/${assessment.id}`);
  revalidatePath("/review");
  revalidatePath("/dashboard");
  return ok({ id: assessment.id });
}

export async function completeAssessmentReviewAction(
  input: unknown
): Promise<ActionResult<{ completedAt: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir.");

  const parsed = assessmentDecisionSchema.safeParse(input);
  if (!parsed.success) return fail("Input tidak valid.");

  await syncExpiredOpenPeriods();

  const assessment = await db.assessment.findUnique({
    where: { id: parsed.data.assessmentId },
    include: {
      period: { select: { status: true } },
      auditors: { select: { userId: true } },
      questions: {
        include: {
          answer: {
            select: {
              reviewDecision: true,
              isNa: true,
              naApproved: true,
            },
          },
        },
      },
    },
  });
  if (!assessment) return fail("Assessment tidak ditemukan.");

  const access = evaluateAssessmentAccess(user, {
    id: assessment.id,
    orgUnitId: assessment.orgUnitId,
    status: assessment.status,
    periodStatus: assessment.period.status,
    auditorUserIds: assessment.auditors.map((a) => a.userId),
  });
  if (!access.canReview) {
    return fail("Hanya Auditor penugasan yang dapat menyelesaikan tinjauan.");
  }

  const unreviewed = sortAssessmentQuestions(assessment.questions).filter(
    (q) =>
      !q.answer?.reviewDecision ||
      q.answer.reviewDecision === "REVISION_REQUESTED"
  );
  if (unreviewed.length > 0) {
    return fail(
      `Tinjauan belum dapat diselesaikan: masih ada ${unreviewed.length} butir belum disetujui/divalidasi (${unreviewed.slice(0, 5).map((q) => q.clauseCode).join(", ")}).`
    );
  }

  const pendingNa = assessment.questions.filter(
    (q) => q.answer?.isNa && q.answer.naApproved === null
  );
  if (pendingNa.length > 0) {
    return fail(
      `Masih ada ${pendingNa.length} permintaan N/A yang belum diputuskan (setuju/tolak).`
    );
  }

  assertAssessmentTransition(assessment.status, "COMPLETED", "AUDITOR");

  const completedAt = new Date();
  await db.$transaction(async (tx) => {
    await tx.assessment.update({
      where: { id: assessment.id },
      data: {
        status: "COMPLETED",
        completedAt,
      },
    });
    await recordAuditLog(tx, {
      actorId: user.id,
      actorEmail: user.email,
      action: "ASSESSMENT_COMPLETED",
      entityType: "Assessment",
      entityId: assessment.id,
      summary: `Auditor menyelesaikan tinjauan assessment (${assessment.questions.length} butir tervalidasi)`,
    });
  });

  revalidatePath(`/assessments/${assessment.id}`);
  revalidatePath("/review");
  revalidatePath("/dashboard");
  return ok({ completedAt: completedAt.toISOString() });
}

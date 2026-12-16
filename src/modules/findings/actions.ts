"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { evaluateAssessmentAccess, getCurrentUser } from "@/lib/rbac";
import { recordAuditLog } from "@/modules/audit-log";
import { updateMitigationSchema, verifyFindingSchema } from "./schema";
import { assertFindingTransition } from "./transitions";

export async function updateFindingMitigationAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir.");

  const parsed = updateMitigationSchema.safeParse(input);
  if (!parsed.success) {
    return fail(
      parsed.error.issues[0]?.message ?? "Isian tindak lanjut temuan tidak valid."
    );
  }

  const finding = await db.finding.findUnique({
    where: { id: parsed.data.findingId },
    include: {
      evidences: { select: { id: true } },
      answer: {
        include: {
          assessmentQuestion: {
            include: {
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
          },
        },
      },
    },
  });

  if (!finding) return fail("Temuan tidak ditemukan.");

  const asm = finding.answer.assessmentQuestion.assessment;
  const access = evaluateAssessmentAccess(user, {
    id: asm.id,
    orgUnitId: asm.orgUnitId,
    status: asm.status,
    periodStatus: asm.period.status,
    auditorUserIds: asm.auditors.map((a) => a.userId),
  });

  if (!access.canUpdateMitigationAsAuditee) {
    return fail(
      "Hanya Auditee departemen terkait yang dapat mengisi rencana mitigasi temuan ini."
    );
  }

  if (parsed.data.submitForVerification && finding.evidences.length === 0) {
    return fail(
      "Lampirkan minimal satu bukti perbaikan (berkas atau tautan) sebelum mengajukan verifikasi ke auditor."
    );
  }

  const nextStatus = parsed.data.submitForVerification
    ? "WAITING_VERIFICATION"
    : "IN_PROGRESS";

  assertFindingTransition(finding.followUpStatus, nextStatus, "AUDITEE");

  await db.$transaction(async (tx) => {
    await tx.finding.update({
      where: { id: finding.id },
      data: {
        mitigationPlan: parsed.data.mitigationPlan,
        picName: parsed.data.picName,
        followUpStatus: nextStatus,
      },
    });

    if (parsed.data.progressNote && parsed.data.progressNote.trim().length > 0) {
      await tx.findingProgress.create({
        data: {
          findingId: finding.id,
          note: parsed.data.progressNote.trim(),
          createdById: user.id,
        },
      });
    }

    await recordAuditLog(tx, {
      actorId: user.id,
      actorEmail: user.email,
      action: parsed.data.submitForVerification
        ? "FINDING_SUBMITTED_FOR_VERIFICATION"
        : "FINDING_MITIGATION_UPDATED",
      entityType: "Finding",
      entityId: finding.id,
      summary: `Auditee memperbarui mitigasi temuan (PIC: ${parsed.data.picName}, status: ${nextStatus})`,
    });
  });

  revalidatePath("/findings");
  revalidatePath("/dashboard");
  return ok({ id: finding.id });
}

export async function verifyFindingAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir.");

  const parsed = verifyFindingSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Input verifikasi tidak valid.");
  }

  if (
    parsed.data.decision === "REOPEN" &&
    (!parsed.data.verificationNote || parsed.data.verificationNote.trim().length < 5)
  ) {
    return fail("Catatan alasan wajib diisi saat mengembalikan perbaikan temuan.");
  }

  const finding = await db.finding.findUnique({
    where: { id: parsed.data.findingId },
    include: {
      answer: {
        include: {
          assessmentQuestion: {
            include: {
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
          },
        },
      },
    },
  });

  if (!finding) return fail("Temuan tidak ditemukan.");

  const asm = finding.answer.assessmentQuestion.assessment;
  const access = evaluateAssessmentAccess(user, {
    id: asm.id,
    orgUnitId: asm.orgUnitId,
    status: asm.status,
    periodStatus: asm.period.status,
    auditorUserIds: asm.auditors.map((a) => a.userId),
  });

  if (!access.canManageFindingsAsAuditor) {
    return fail(
      "Hanya Auditor penugasan yang dapat memverifikasi dan menutup temuan ini."
    );
  }

  const nextStatus = parsed.data.decision === "CLOSE" ? "CLOSED" : "IN_PROGRESS";
  assertFindingTransition(finding.followUpStatus, nextStatus, "AUDITOR");

  await db.$transaction(async (tx) => {
    await tx.finding.update({
      where: { id: finding.id },
      data: {
        followUpStatus: nextStatus,
        verifiedById: parsed.data.decision === "CLOSE" ? user.id : null,
        verifiedAt: parsed.data.decision === "CLOSE" ? new Date() : null,
      },
    });

    await tx.findingProgress.create({
      data: {
        findingId: finding.id,
        note:
          parsed.data.decision === "CLOSE"
            ? `Diverifikasi dan ditutup oleh auditor${parsed.data.verificationNote ? `: ${parsed.data.verificationNote}` : "."}`
            : `Dikembalikan auditor untuk perbaikan lanjutan: ${parsed.data.verificationNote}`,
        createdById: user.id,
      },
    });

    await recordAuditLog(tx, {
      actorId: user.id,
      actorEmail: user.email,
      action:
        parsed.data.decision === "CLOSE"
          ? "FINDING_CLOSED"
          : "FINDING_REOPENED",
      entityType: "Finding",
      entityId: finding.id,
      summary: `Auditor ${parsed.data.decision === "CLOSE" ? "memverifikasi dan menutup" : "mengembalikan"} temuan ${finding.id}`,
    });
  });

  revalidatePath("/findings");
  revalidatePath("/dashboard");
  return ok({ id: finding.id });
}

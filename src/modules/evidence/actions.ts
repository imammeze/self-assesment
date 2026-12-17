"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { sanitizeDisplayFilename } from "@/lib/format";
import {
  evaluateAssessmentAccess,
  getCurrentUser,
  type AssessmentAccessTarget,
} from "@/lib/rbac";
import { getStorageDriver } from "@/lib/storage";
import { recordAuditLog } from "@/modules/audit-log";
import { syncExpiredOpenPeriods } from "@/modules/periods";
import { detectAllowedEvidenceType } from "./magic-bytes";

const linkEvidenceSchema = z.object({
  assessmentQuestionId: z.string().min(1),
  url: z
    .string()
    .trim()
    .url("Masukkan tautan URL yang lengkap (diawali https:// atau http://).")
    .refine(
      (val) => val.startsWith("https://") || val.startsWith("http://"),
      "Tautan harus menggunakan protokol https:// atau http://."
    ),
  description: z
    .string()
    .trim()
    .min(3, "Keterangan tautan wajib diisi (minimal 3 karakter).")
    .max(500),
});

const findingLinkEvidenceSchema = z.object({
  findingId: z.string().min(1),
  url: z
    .string()
    .trim()
    .url("Masukkan tautan URL yang valid.")
    .refine(
      (val) => val.startsWith("https://") || val.startsWith("http://"),
      "Tautan harus menggunakan protokol https:// atau http://."
    ),
  description: z
    .string()
    .trim()
    .min(3, "Keterangan bukti perbaikan wajib diisi.")
    .max(500),
});

const deleteEvidenceSchema = z.object({
  evidenceId: z.string().min(1),
});

const rejectEvidenceSchema = z.object({
  evidenceId: z.string().min(1),
  isRejected: z.boolean(),
  rejectionNote: z.string().trim().max(500).optional(),
});

async function getMaxEvidenceBytes(): Promise<number> {
  const setting = await db.appSetting.findUnique({
    where: { key: "evidence.maxFileSizeMb" },
  });
  const mb = Number(setting?.value ?? 20);
  const clamped = Number.isFinite(mb) && mb > 0 && mb <= 100 ? mb : 20;
  return clamped * 1024 * 1024;
}

function buildStorageKey(extension: string): string {
  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  const randomName = crypto.randomBytes(16).toString("hex");
  return `${yyyy}/${mm}/${randomName}.${extension}`;
}

async function resolveQuestionAccess(assessmentQuestionId: string) {
  await syncExpiredOpenPeriods();

  const question = await db.assessmentQuestion.findUnique({
    where: { id: assessmentQuestionId },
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
  });

  if (!question) return null;

  const target: AssessmentAccessTarget = {
    id: question.assessment.id,
    orgUnitId: question.assessment.orgUnitId,
    status: question.assessment.status,
    periodStatus: question.assessment.period.status,
    auditorUserIds: question.assessment.auditors.map((a) => a.userId),
  };

  return { question, target };
}

export async function uploadAnswerEvidenceAction(
  formData: FormData
): Promise<ActionResult<{ id: string; originalName: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir. Silakan masuk kembali.");

  const assessmentQuestionId = String(
    formData.get("assessmentQuestionId") ?? ""
  ).trim();
  const description = String(formData.get("description") ?? "").trim();
  const file = formData.get("file");

  if (!assessmentQuestionId) {
    return fail("Pertanyaan tujuan tidak ditemukan.");
  }
  if (!(file instanceof File) || file.size === 0) {
    return fail("Pilih berkas evidence terlebih dahulu.");
  }

  const maxBytes = await getMaxEvidenceBytes();
  if (file.size > maxBytes) {
    return fail(
      `Ukuran berkas melebihi batas maksimum ${Math.round(maxBytes / (1024 * 1024))} MB.`
    );
  }

  const resolved = await resolveQuestionAccess(assessmentQuestionId);
  if (!resolved) return fail("Pertanyaan tidak ditemukan.");

  const access = evaluateAssessmentAccess(user, resolved.target);
  if (!access.canAnswer) {
    return fail(
      "Anda tidak dapat menambah evidence pada assessment ini (periksa hak akses atau status assessment)."
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const detected = detectAllowedEvidenceType(buffer, file.name);
  if (!detected) {
    return fail(
      "Tipe berkas tidak diizinkan atau isi berkas tidak cocok dengan ekstensinya. Format yang diterima: PDF, PNG, JPG, WebP, DOCX, XLSX, PPTX, DOC, XLS."
    );
  }

  const safeName = sanitizeDisplayFilename(file.name);
  const storageKey = buildStorageKey(detected.extension);
  const storage = getStorageDriver();

  await storage.putObject({
    key: storageKey,
    body: buffer,
    contentType: detected.mimeType,
  });

  try {
    const created = await db.$transaction(async (tx) => {
      const answer = await tx.answer.upsert({
        where: { assessmentQuestionId },
        update: {},
        create: {
          assessmentQuestionId,
          createdById: user.id,
        },
      });

      const evidence = await tx.evidence.create({
        data: {
          answerId: answer.id,
          type: "FILE",
          originalName: safeName,
          storageKey,
          mimeType: detected.mimeType,
          sizeBytes: buffer.length,
          description: description || null,
          createdById: user.id,
        },
      });

      await recordAuditLog(tx, {
        actorId: user.id,
        actorEmail: user.email,
        action: "EVIDENCE_FILE_UPLOADED",
        entityType: "Evidence",
        entityId: evidence.id,
        summary: `Mengunggah berkas evidence '${safeName}' pada klausul ${resolved.question.clauseCode}`,
      });

      return evidence;
    });

    revalidatePath(`/assessments/${resolved.target.id}`);
    return ok({ id: created.id, originalName: safeName });
  } catch (err) {
    await storage.deleteObject(storageKey).catch(() => undefined);
    return fail(
      err instanceof Error ? "Gagal menyimpan berkas evidence." : "Terjadi galat."
    );
  }
}

export async function addAnswerLinkEvidenceAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir.");

  const parsed = linkEvidenceSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Tautan evidence tidak valid.");
  }

  const resolved = await resolveQuestionAccess(parsed.data.assessmentQuestionId);
  if (!resolved) return fail("Pertanyaan tidak ditemukan.");

  const access = evaluateAssessmentAccess(user, resolved.target);
  if (!access.canAnswer) {
    return fail("Anda tidak dapat menambah evidence pada assessment ini.");
  }

  const created = await db.$transaction(async (tx) => {
    const answer = await tx.answer.upsert({
      where: { assessmentQuestionId: parsed.data.assessmentQuestionId },
      update: {},
      create: {
        assessmentQuestionId: parsed.data.assessmentQuestionId,
        createdById: user.id,
      },
    });

    const evidence = await tx.evidence.create({
      data: {
        answerId: answer.id,
        type: "LINK",
        url: parsed.data.url,
        description: parsed.data.description,
        createdById: user.id,
      },
    });

    await recordAuditLog(tx, {
      actorId: user.id,
      actorEmail: user.email,
      action: "EVIDENCE_LINK_ADDED",
      entityType: "Evidence",
      entityId: evidence.id,
      summary: `Menambahkan tautan evidence pada klausul ${resolved.question.clauseCode}`,
    });

    return evidence;
  });

  revalidatePath(`/assessments/${resolved.target.id}`);
  return ok({ id: created.id });
}

export async function deleteEvidenceAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir.");

  const parsed = deleteEvidenceSchema.safeParse(input);
  if (!parsed.success) return fail("ID evidence tidak valid.");

  await syncExpiredOpenPeriods();

  const evidence = await db.evidence.findUnique({
    where: { id: parsed.data.evidenceId },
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
      finding: {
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
      },
    },
  });

  if (!evidence) return fail("Evidence tidak ditemukan.");

  const asm =
    evidence.answer?.assessmentQuestion.assessment ??
    evidence.finding?.answer.assessmentQuestion.assessment;

  if (!asm) return fail("Assessment terkait tidak ditemukan.");

  const access = evaluateAssessmentAccess(user, {
    id: asm.id,
    orgUnitId: asm.orgUnitId,
    status: asm.status,
    periodStatus: asm.period.status,
    auditorUserIds: asm.auditors.map((a) => a.userId),
  });

  const allowed = evidence.answer
    ? access.canAnswer
    : access.canUpdateMitigationAsAuditee &&
      evidence.finding?.followUpStatus !== "CLOSED";

  if (!allowed) {
    return fail("Evidence sudah terkunci atau Anda tidak berhak menghapusnya.");
  }

  await db.$transaction(async (tx) => {
    await tx.evidence.delete({ where: { id: evidence.id } });
    await recordAuditLog(tx, {
      actorId: user.id,
      actorEmail: user.email,
      action: "EVIDENCE_DELETED",
      entityType: "Evidence",
      entityId: evidence.id,
      summary: `Menghapus evidence ${evidence.originalName ?? evidence.url ?? evidence.id}`,
    });
  });

  if (evidence.storageKey) {
    await getStorageDriver()
      .deleteObject(evidence.storageKey)
      .catch(() => undefined);
  }

  revalidatePath(`/assessments/${asm.id}`);
  revalidatePath("/findings");
  return ok({ id: evidence.id });
}

export async function rejectEvidenceAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir.");

  const parsed = rejectEvidenceSchema.safeParse(input);
  if (!parsed.success) return fail("Input penolakan evidence tidak valid.");

  if (
    parsed.data.isRejected &&
    (!parsed.data.rejectionNote || parsed.data.rejectionNote.trim().length < 3)
  ) {
    return fail("Catatan alasan wajib diisi saat menolak evidence.");
  }

  await syncExpiredOpenPeriods();

  const evidence = await db.evidence.findUnique({
    where: { id: parsed.data.evidenceId },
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

  if (!evidence?.answer) return fail("Evidence jawaban tidak ditemukan.");

  const asm = evidence.answer.assessmentQuestion.assessment;
  const access = evaluateAssessmentAccess(user, {
    id: asm.id,
    orgUnitId: asm.orgUnitId,
    status: asm.status,
    periodStatus: asm.period.status,
    auditorUserIds: asm.auditors.map((a) => a.userId),
  });

  if (!access.canReview) {
    return fail("Hanya Auditor penugasan yang dapat menolak atau menerima evidence.");
  }

  await db.$transaction(async (tx) => {
    await tx.evidence.update({
      where: { id: evidence.id },
      data: {
        isRejected: parsed.data.isRejected,
        rejectionNote: parsed.data.isRejected
          ? parsed.data.rejectionNote?.trim() ?? null
          : null,
      },
    });

    await recordAuditLog(tx, {
      actorId: user.id,
      actorEmail: user.email,
      action: parsed.data.isRejected
        ? "EVIDENCE_REJECTED"
        : "EVIDENCE_REJECTION_CLEARED",
      entityType: "Evidence",
      entityId: evidence.id,
      summary: parsed.data.isRejected
        ? `Auditor menolak evidence: ${parsed.data.rejectionNote}`
        : `Auditor membatalkan penolakan evidence ${evidence.id}`,
    });
  });

  revalidatePath(`/assessments/${asm.id}`);
  return ok({ id: evidence.id });
}

export async function uploadFindingEvidenceAction(
  formData: FormData
): Promise<ActionResult<{ id: string; originalName: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir.");

  const findingId = String(formData.get("findingId") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const file = formData.get("file");

  if (!findingId) return fail("Temuan tidak ditemukan.");
  if (!(file instanceof File) || file.size === 0) {
    return fail("Pilih berkas bukti perbaikan terlebih dahulu.");
  }

  const maxBytes = await getMaxEvidenceBytes();
  if (file.size > maxBytes) {
    return fail(
      `Ukuran berkas melebihi batas maksimum ${Math.round(maxBytes / (1024 * 1024))} MB.`
    );
  }

  const finding = await db.finding.findUnique({
    where: { id: findingId },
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
  if (finding.followUpStatus === "CLOSED") {
    return fail("Temuan sudah ditutup dan tidak dapat diubah.");
  }

  const asm = finding.answer.assessmentQuestion.assessment;
  const access = evaluateAssessmentAccess(user, {
    id: asm.id,
    orgUnitId: asm.orgUnitId,
    status: asm.status,
    periodStatus: asm.period.status,
    auditorUserIds: asm.auditors.map((a) => a.userId),
  });

  if (!access.canUpdateMitigationAsAuditee) {
    return fail("Hanya Auditee departemen terkait yang dapat mengunggah bukti perbaikan.");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const detected = detectAllowedEvidenceType(buffer, file.name);
  if (!detected) {
    return fail("Tipe berkas tidak diizinkan atau tidak cocok dengan isi berkas.");
  }

  const safeName = sanitizeDisplayFilename(file.name);
  const storageKey = buildStorageKey(detected.extension);
  const storage = getStorageDriver();

  await storage.putObject({
    key: storageKey,
    body: buffer,
    contentType: detected.mimeType,
  });

  try {
    const created = await db.$transaction(async (tx) => {
      const ev = await tx.evidence.create({
        data: {
          findingId: finding.id,
          type: "FILE",
          originalName: safeName,
          storageKey,
          mimeType: detected.mimeType,
          sizeBytes: buffer.length,
          description: description || null,
          createdById: user.id,
        },
      });
      await recordAuditLog(tx, {
        actorId: user.id,
        actorEmail: user.email,
        action: "FINDING_EVIDENCE_UPLOADED",
        entityType: "Finding",
        entityId: finding.id,
        summary: `Mengunggah bukti perbaikan '${safeName}' untuk temuan ${finding.id}`,
      });
      return ev;
    });

    revalidatePath("/findings");
    return ok({ id: created.id, originalName: safeName });
  } catch {
    await storage.deleteObject(storageKey).catch(() => undefined);
    return fail("Gagal menyimpan bukti perbaikan.");
  }
}

export async function addFindingLinkEvidenceAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir.");

  const parsed = findingLinkEvidenceSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Tautan bukti perbaikan tidak valid.");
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
  if (finding.followUpStatus === "CLOSED") {
    return fail("Temuan sudah ditutup.");
  }

  const asm = finding.answer.assessmentQuestion.assessment;
  const access = evaluateAssessmentAccess(user, {
    id: asm.id,
    orgUnitId: asm.orgUnitId,
    status: asm.status,
    periodStatus: asm.period.status,
    auditorUserIds: asm.auditors.map((a) => a.userId),
  });

  if (!access.canUpdateMitigationAsAuditee) {
    return fail("Hanya Auditee departemen terkait yang dapat menambah tautan bukti perbaikan.");
  }

  const created = await db.$transaction(async (tx) => {
    const ev = await tx.evidence.create({
      data: {
        findingId: finding.id,
        type: "LINK",
        url: parsed.data.url,
        description: parsed.data.description,
        createdById: user.id,
      },
    });
    await recordAuditLog(tx, {
      actorId: user.id,
      actorEmail: user.email,
      action: "FINDING_EVIDENCE_LINK_ADDED",
      entityType: "Finding",
      entityId: finding.id,
      summary: `Menambah tautan bukti perbaikan untuk temuan ${finding.id}`,
    });
    return ev;
  });

  revalidatePath("/findings");
  return ok({ id: created.id });
}

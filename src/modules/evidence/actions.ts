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
  type SessionUser,
} from "@/lib/rbac";
import { getStorageDriver } from "@/lib/storage";
import { recordAuditLog } from "@/modules/audit-log";
import { syncExpiredOpenPeriods } from "@/modules/periods";
import {
  buildContentAddressedStorageKey,
  computeBufferSha256,
  deleteUnreferencedStorageKeys,
  findReusableEvidenceObject,
} from "./dedup";
import {
  detectAllowedEvidenceType,
  getExpectedMimeForFilename,
  isAllowedEvidenceExtension,
} from "./magic-bytes";
import { getMaxEvidenceFileSizeMb } from "./queries";
import { extractEvidenceFilePayload } from "./server-payload";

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

const checkEvidenceHashSchema = z.object({
  fileHash: z.string().trim().regex(/^[a-f0-9]{64}$/),
  originalName: z.string().trim().min(1).max(260),
});

export async function checkEvidenceHashAction(
  input: unknown
): Promise<ActionResult<{ exists: boolean }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir.");

  const parsed = checkEvidenceHashSchema.safeParse(input);
  if (!parsed.success) return ok({ exists: false });

  if (!isAllowedEvidenceExtension(parsed.data.originalName)) {
    return ok({ exists: false });
  }

  const match = await findReusableEvidenceObject(
    parsed.data.fileHash,
    parsed.data.originalName
  );
  return ok({ exists: Boolean(match) });
}

type StoredEvidenceResolution =
  | {
      ok: true;
      storageKey: string;
      fileHash: string;
      mimeType: string;
      sizeBytes: number;
      originalName: string;
      storedNewFile: boolean;
    }
  | { ok: false; error: string };

async function resolveOrStoreEvidenceObject(
  formData: FormData,
  maxBytes: number,
  emptyMessage: string
): Promise<StoredEvidenceResolution> {
  const file = formData.get("file");
  const submittedHash = String(formData.get("fileHash") ?? "")
    .trim()
    .toLowerCase();
  const submittedOriginalName = String(formData.get("originalName") ?? "").trim();

  if (!(file instanceof File) || file.size === 0) {
    if (/^[a-f0-9]{64}$/.test(submittedHash) && submittedOriginalName) {
      const reusable = await findReusableEvidenceObject(
        submittedHash,
        submittedOriginalName
      );
      if (!reusable) {
        return { ok: false, error: "EVIDENCE_MISSING_REUPLOAD" };
      }
      return {
        ok: true,
        ...reusable,
        originalName: sanitizeDisplayFilename(submittedOriginalName),
        storedNewFile: false,
      };
    }
    return { ok: false, error: emptyMessage };
  }

  const prepared = await extractEvidenceFilePayload(
    formData,
    maxBytes,
    emptyMessage
  );
  if (!prepared.ok) {
    return { ok: false, error: prepared.error };
  }

  const fileHash = computeBufferSha256(prepared.buffer);
  const reusable = await findReusableEvidenceObject(
    fileHash,
    prepared.originalName
  );
  if (reusable) {
    return {
      ok: true,
      ...reusable,
      originalName: prepared.originalName,
      storedNewFile: false,
    };
  }

  const storageKey = buildContentAddressedStorageKey(
    fileHash,
    prepared.detected.extension
  );
  await getStorageDriver().putObject({
    key: storageKey,
    body: prepared.buffer,
    contentType: prepared.detected.mimeType,
  });

  return {
    ok: true,
    storageKey,
    fileHash,
    mimeType: prepared.detected.mimeType,
    sizeBytes: prepared.buffer.length,
    originalName: prepared.originalName,
    storedNewFile: true,
  };
}

async function getMaxEvidenceBytes(): Promise<number> {
  const mb = await getMaxEvidenceFileSizeMb();
  return mb * 1024 * 1024;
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

type ResolvedEvidenceTarget =
  | {
      ok: true;
      targetType: "answer";
      assessmentQuestionId: string;
      assessmentId: string;
      clauseCode: string;
    }
  | {
      ok: true;
      targetType: "finding";
      findingId: string;
      assessmentId: string;
    }
  | { ok: false; error: string };

async function resolveEvidenceTarget(
  user: SessionUser,
  targetType: "answer" | "finding",
  targetId: string
): Promise<ResolvedEvidenceTarget> {
  if (targetType === "answer") {
    const resolved = await resolveQuestionAccess(targetId);
    if (!resolved) return { ok: false, error: "Pertanyaan tidak ditemukan." };

    const access = evaluateAssessmentAccess(user, resolved.target);
    if (!access.canAnswer) {
      return {
        ok: false,
        error:
          "Anda tidak dapat menambah evidence pada assessment ini (periksa hak akses atau status assessment).",
      };
    }

    return {
      ok: true,
      targetType: "answer",
      assessmentQuestionId: targetId,
      assessmentId: resolved.target.id,
      clauseCode: resolved.question.clauseCode,
    };
  }

  await syncExpiredOpenPeriods();

  const finding = await db.finding.findUnique({
    where: { id: targetId },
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

  if (!finding) return { ok: false, error: "Temuan tidak ditemukan." };
  if (finding.followUpStatus === "CLOSED") {
    return { ok: false, error: "Temuan sudah ditutup dan tidak dapat diubah." };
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
    return {
      ok: false,
      error:
        "Hanya Auditee departemen terkait yang dapat mengunggah bukti perbaikan.",
    };
  }

  return {
    ok: true,
    targetType: "finding",
    findingId: finding.id,
    assessmentId: asm.id,
  };
}

async function persistUploadedEvidenceRecord(params: {
  target: Extract<ResolvedEvidenceTarget, { ok: true }>;
  user: SessionUser;
  stored: Extract<StoredEvidenceResolution, { ok: true }>;
  description: string;
}): Promise<ActionResult<{ id: string; originalName: string }>> {
  const { target, user, stored, description } = params;

  try {
    const created = await db.$transaction(async (tx) => {
      let answerId: string | undefined;
      if (target.targetType === "answer") {
        const answer = await tx.answer.upsert({
          where: { assessmentQuestionId: target.assessmentQuestionId },
          update: {},
          create: {
            assessmentQuestionId: target.assessmentQuestionId,
            createdById: user.id,
          },
        });
        answerId = answer.id;
      }

      const evidence = await tx.evidence.create({
        data: {
          answerId,
          findingId: target.targetType === "finding" ? target.findingId : undefined,
          type: "FILE",
          originalName: stored.originalName,
          storageKey: stored.storageKey,
          fileHash: stored.fileHash,
          mimeType: stored.mimeType,
          sizeBytes: stored.sizeBytes,
          description: description || null,
          createdById: user.id,
        },
      });

      await recordAuditLog(tx, {
        actorId: user.id,
        actorEmail: user.email,
        action:
          target.targetType === "answer"
            ? "EVIDENCE_FILE_UPLOADED"
            : "FINDING_EVIDENCE_UPLOADED",
        entityType: target.targetType === "answer" ? "Evidence" : "Finding",
        entityId: target.targetType === "answer" ? evidence.id : target.findingId,
        summary:
          target.targetType === "answer"
            ? `Mengunggah berkas evidence '${stored.originalName}' pada klausul ${target.clauseCode}`
            : `Mengunggah bukti perbaikan '${stored.originalName}' untuk temuan ${target.findingId}`,
      });

      return evidence;
    });

    if (target.targetType === "answer") {
      revalidatePath(`/assessments/${target.assessmentId}`);
    } else {
      revalidatePath("/findings");
    }

    return ok({ id: created.id, originalName: stored.originalName });
  } catch {
    if (stored.storedNewFile) {
      await deleteUnreferencedStorageKeys([stored.storageKey]);
    }
    return fail(
      target.targetType === "answer"
        ? "Gagal menyimpan berkas evidence."
        : "Gagal menyimpan bukti perbaikan."
    );
  }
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

  if (!assessmentQuestionId) {
    return fail("Pertanyaan tujuan tidak ditemukan.");
  }

  const maxBytes = await getMaxEvidenceBytes();
  const target = await resolveEvidenceTarget(user, "answer", assessmentQuestionId);
  if (!target.ok) return fail(target.error);

  const stored = await resolveOrStoreEvidenceObject(
    formData,
    maxBytes,
    "Pilih berkas evidence terlebih dahulu."
  );
  if (!stored.ok) {
    return fail(stored.error);
  }

  return persistUploadedEvidenceRecord({
    target,
    user,
    stored,
    description,
  });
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
    await deleteUnreferencedStorageKeys([evidence.storageKey]);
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

const requestPresignedUploadSchema = z.object({
  targetType: z.enum(["answer", "finding"]),
  targetId: z.string().min(1).max(64),
  originalName: z.string().trim().min(1).max(260),
  sizeBytes: z.number().int().positive(),
  fileHash: z
    .string()
    .trim()
    .regex(/^[a-f0-9]{64}$/)
    .nullable()
    .optional(),
});

const finalizePresignedUploadSchema = z.object({
  targetType: z.enum(["answer", "finding"]),
  targetId: z.string().min(1).max(64),
  stagingKey: z
    .string()
    .trim()
    .regex(/^staging\/[a-f0-9-]{36}\.[a-z0-9]+$/),
  originalName: z.string().trim().min(1).max(260),
  description: z.string().trim().max(500).optional(),
});

export type PresignedUploadRequestResult =
  | { mode: "direct" }
  | { mode: "dedup" }
  | {
      mode: "presigned";
      uploadUrl: string;
      stagingKey: string;
      contentType: string;
    };

export async function requestEvidenceUploadUrlAction(
  input: unknown
): Promise<ActionResult<PresignedUploadRequestResult>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir. Silakan masuk kembali.");

  const parsed = requestPresignedUploadSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Permintaan unggahan berkas tidak valid.");
  }

  const target = await resolveEvidenceTarget(
    user,
    parsed.data.targetType,
    parsed.data.targetId
  );
  if (!target.ok) return fail(target.error);

  const sanitizedName = sanitizeDisplayFilename(parsed.data.originalName);
  const expectedMime = getExpectedMimeForFilename(sanitizedName);
  if (!isAllowedEvidenceExtension(sanitizedName) || !expectedMime) {
    return fail(
      "Tipe berkas tidak diizinkan. Format yang diterima: PDF, PNG, JPG, WebP, DOCX, XLSX, PPTX, DOC, XLS."
    );
  }

  const maxBytes = await getMaxEvidenceBytes();
  const maxMb = Math.round(maxBytes / (1024 * 1024));
  if (parsed.data.sizeBytes > maxBytes) {
    return fail(`Ukuran berkas melebihi batas maksimum ${maxMb} MB.`);
  }

  if (parsed.data.fileHash) {
    const reusable = await findReusableEvidenceObject(
      parsed.data.fileHash,
      sanitizedName
    );
    if (reusable) {
      return ok({ mode: "dedup" });
    }
  }

  const driver = getStorageDriver();
  if (!driver.createPresignedPutUrl) {
    return ok({ mode: "direct" });
  }

  const ext = sanitizedName.toLowerCase().split(".").pop() ?? "bin";
  const stagingKey = `staging/${crypto.randomUUID()}.${ext}`;
  const uploadUrl = await driver.createPresignedPutUrl({
    key: stagingKey,
    contentType: expectedMime,
    expiresInSeconds: 120,
  });

  return ok({
    mode: "presigned",
    uploadUrl,
    stagingKey,
    contentType: expectedMime,
  });
}

export async function finalizePresignedEvidenceAction(
  input: unknown
): Promise<ActionResult<{ id: string; originalName: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir. Silakan masuk kembali.");

  const parsed = finalizePresignedUploadSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Konfirmasi unggahan berkas tidak valid.");
  }

  const target = await resolveEvidenceTarget(
    user,
    parsed.data.targetType,
    parsed.data.targetId
  );
  if (!target.ok) return fail(target.error);

  const driver = getStorageDriver();
  if (!driver.inspectObject || !driver.promoteObject) {
    return fail("Driver penyimpanan tidak mendukung verifikasi presigned URL.");
  }

  const { stagingKey } = parsed.data;
  const sanitizedName = sanitizeDisplayFilename(parsed.data.originalName);
  const maxBytes = await getMaxEvidenceBytes();
  const maxMb = Math.round(maxBytes / (1024 * 1024));

  let storedResolution: Extract<StoredEvidenceResolution, { ok: true }> | null =
    null;

  try {
    const inspected = await driver.inspectObject(stagingKey, maxBytes);
    if (!inspected) {
      return fail("Berkas unggahan tidak ditemukan di penyimpanan.");
    }
    if (inspected.tooLarge || inspected.sizeBytes > maxBytes) {
      return fail(`Ukuran berkas melebihi batas maksimum ${maxMb} MB.`);
    }
    if (inspected.sizeBytes <= 0) {
      return fail("Berkas unggahan kosong.");
    }

    const detected = detectAllowedEvidenceType(
      inspected.headerBytes,
      sanitizedName
    );
    if (!detected) {
      return fail(
        "Tipe berkas tidak diizinkan atau isi berkas tidak cocok dengan ekstensinya. Format yang diterima: PDF, PNG, JPG, WebP, DOCX, XLSX, PPTX, DOC, XLS."
      );
    }

    const reusable = await findReusableEvidenceObject(
      inspected.sha256Hex,
      sanitizedName
    );
    if (reusable) {
      storedResolution = {
        ok: true,
        ...reusable,
        originalName: sanitizedName,
        storedNewFile: false,
      };
    } else {
      const finalKey = buildContentAddressedStorageKey(
        inspected.sha256Hex,
        detected.extension
      );
      await driver.promoteObject(stagingKey, finalKey);
      storedResolution = {
        ok: true,
        storageKey: finalKey,
        fileHash: inspected.sha256Hex,
        mimeType: detected.mimeType,
        sizeBytes: inspected.sizeBytes,
        originalName: sanitizedName,
        storedNewFile: true,
      };
    }
  } finally {
    if (!storedResolution?.storedNewFile) {
      await driver.deleteObject(stagingKey).catch(() => undefined);
    }
  }

  return persistUploadedEvidenceRecord({
    target,
    user,
    stored: storedResolution,
    description: parsed.data.description?.trim() ?? "",
  });
}

export async function uploadFindingEvidenceAction(
  formData: FormData
): Promise<ActionResult<{ id: string; originalName: string }>> {
  const user = await getCurrentUser();
  if (!user) return fail("Sesi Anda sudah berakhir.");

  const findingId = String(formData.get("findingId") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();

  if (!findingId) return fail("Temuan tidak ditemukan.");

  const maxBytes = await getMaxEvidenceBytes();
  const target = await resolveEvidenceTarget(user, "finding", findingId);
  if (!target.ok) return fail(target.error);

  const stored = await resolveOrStoreEvidenceObject(
    formData,
    maxBytes,
    "Pilih berkas bukti perbaikan terlebih dahulu."
  );
  if (!stored.ok) {
    return fail(stored.error);
  }

  return persistUploadedEvidenceRecord({
    target,
    user,
    stored,
    description,
  });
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

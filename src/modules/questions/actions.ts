"use server";

import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/rbac";
import { recordAuditLog } from "@/modules/audit-log";
import {
  buildExcelImportBatchPlan,
  parseQuestionWorkbook,
  type ExcelImportPreview,
  type ExistingQuestionSnapshot,
} from "./excel-import";
import {
  buildQuestionFilterWhere,
  getQuestionDeleteBlockReason,
  partitionQuestionsForDelete,
} from "./filter";
import {
  archiveQuestionSchema,
  bulkDeleteQuestionsSchema,
  bulkWeightByCategorySchema,
  createQuestionSchema,
  deleteQuestionSchema,
  duplicateQuestionSchema,
  updateQuestionSchema,
} from "./schema";

async function requireAdminSession() {
  const user = await getCurrentUser();
  if (!user || !user.isAdmin) return null;
  return user;
}

export async function createQuestionAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = createQuestionSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian pertanyaan tidak valid.");
  }

  const data = parsed.data;
  if (!data.allUnits && data.targetOrgUnitIds.length === 0) {
    return fail("Pilih minimal satu unit auditee tujuan atau aktifkan 'Semua unit auditee'.");
  }

  const created = await db.$transaction(async (tx) => {
    const question = await tx.question.create({
      data: {
        standardId: data.standardId,
        categoryId: data.categoryId,
        clauseId: data.clauseId,
        text: data.text,
        weight: data.weight,
        evidenceGuidance: data.evidenceGuidance || null,
        allowNa: data.allowNa,
        allUnits: data.allUnits,
        sortOrder: data.sortOrder,
        createdById: admin.id,
        options: {
          create: data.options.map((opt, idx) => ({
            label: opt.label,
            score: opt.score,
            sortOrder: opt.sortOrder || idx + 1,
            createdById: admin.id,
          })),
        },
        targets: data.allUnits
          ? undefined
          : {
              create: data.targetOrgUnitIds.map((orgUnitId) => ({
                orgUnitId,
              })),
            },
      },
    });

    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "QUESTION_CREATED",
      entityType: "Question",
      entityId: question.id,
      summary: `Menambah pertanyaan baru (bobot ${question.weight}, ${data.options.length} opsi)`,
    });

    return question;
  });

  revalidatePath("/admin/questions");
  return ok({ id: created.id });
}

export async function updateQuestionAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = updateQuestionSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian pertanyaan tidak valid.");
  }

  const data = parsed.data;
  if (!data.allUnits && data.targetOrgUnitIds.length === 0) {
    return fail("Pilih minimal satu unit auditee tujuan atau aktifkan 'Semua unit auditee'.");
  }

  await db.$transaction(async (tx) => {
    await tx.question.update({
      where: { id: data.id },
      data: {
        standardId: data.standardId,
        categoryId: data.categoryId,
        clauseId: data.clauseId,
        text: data.text,
        weight: data.weight,
        evidenceGuidance: data.evidenceGuidance || null,
        allowNa: data.allowNa,
        allUnits: data.allUnits,
        sortOrder: data.sortOrder,
        status: data.status,
      },
    });

    await tx.questionOption.deleteMany({ where: { questionId: data.id } });
    await tx.questionOption.createMany({
      data: data.options.map((opt, idx) => ({
        questionId: data.id,
        label: opt.label,
        score: opt.score,
        sortOrder: opt.sortOrder || idx + 1,
        createdById: admin.id,
      })),
    });

    await tx.questionTargetUnit.deleteMany({
      where: { questionId: data.id },
    });
    if (!data.allUnits && data.targetOrgUnitIds.length > 0) {
      await tx.questionTargetUnit.createMany({
        data: data.targetOrgUnitIds.map((orgUnitId) => ({
          questionId: data.id,
          orgUnitId,
        })),
      });
    }

    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "QUESTION_UPDATED",
      entityType: "Question",
      entityId: data.id,
      summary: `Memperbarui pertanyaan (bobot ${data.weight}, status ${data.status}, ${data.options.length} opsi)`,
    });
  });

  revalidatePath("/admin/questions");
  return ok({ id: data.id });
}

export async function archiveQuestionAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = archiveQuestionSchema.safeParse(input);
  if (!parsed.success) return fail("Input tidak valid.");

  await db.$transaction(async (tx) => {
    await tx.question.update({
      where: { id: parsed.data.id },
      data: { status: parsed.data.status },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action:
        parsed.data.status === "ARCHIVED"
          ? "QUESTION_ARCHIVED"
          : "QUESTION_RESTORED",
      entityType: "Question",
      entityId: parsed.data.id,
      summary: `Mengubah status pertanyaan menjadi ${parsed.data.status}`,
    });
  });

  revalidatePath("/admin/questions");
  return ok({ id: parsed.data.id });
}

export async function duplicateQuestionAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = duplicateQuestionSchema.safeParse(input);
  if (!parsed.success) return fail("Input tidak valid.");

  const source = await db.question.findUnique({
    where: { id: parsed.data.id },
    include: {
      options: { orderBy: { sortOrder: "asc" } },
      targets: true,
    },
  });
  if (!source) return fail("Pertanyaan sumber tidak ditemukan.");

  const created = await db.$transaction(async (tx) => {
    const copy = await tx.question.create({
      data: {
        standardId: source.standardId,
        categoryId: source.categoryId,
        clauseId: source.clauseId,
        text: `${source.text} (Salinan)`,
        weight: source.weight,
        evidenceGuidance: source.evidenceGuidance,
        allowNa: source.allowNa,
        allUnits: source.allUnits,
        sortOrder: source.sortOrder + 1,
        createdById: admin.id,
        options: {
          create: source.options.map((opt) => ({
            label: opt.label,
            score: opt.score,
            sortOrder: opt.sortOrder,
            createdById: admin.id,
          })),
        },
        targets: {
          create: source.targets.map((t) => ({ orgUnitId: t.orgUnitId })),
        },
      },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "QUESTION_DUPLICATED",
      entityType: "Question",
      entityId: copy.id,
      summary: `Menyalin pertanyaan dari ${source.id}`,
    });
    return copy;
  });

  revalidatePath("/admin/questions");
  return ok({ id: created.id });
}

export async function bulkUpdateWeightByCategoryAction(
  input: unknown
): Promise<ActionResult<{ updatedCount: number }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = bulkWeightByCategorySchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Input bobot massal tidak valid.");
  }

  const updatedCount = await db.$transaction(async (tx) => {
    const result = await tx.question.updateMany({
      where: { categoryId: parsed.data.categoryId, status: "ACTIVE" },
      data: { weight: parsed.data.weight },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "QUESTIONS_BULK_WEIGHT_UPDATED",
      entityType: "Category",
      entityId: parsed.data.categoryId,
      summary: `Memperbarui bobot massal menjadi ${parsed.data.weight} untuk ${result.count} pertanyaan aktif`,
    });
    return result.count;
  });

  revalidatePath("/admin/questions");
  return ok({ updatedCount });
}

export async function deleteQuestionAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = deleteQuestionSchema.safeParse(input);
  if (!parsed.success) return fail("ID pertanyaan tidak valid.");

  const existing = await db.question.findUnique({
    where: { id: parsed.data.id },
    select: {
      id: true,
      text: true,
      clause: { select: { code: true } },
      _count: { select: { snapshots: true } },
    },
  });

  if (!existing) {
    return fail("Pertanyaan tidak ditemukan.");
  }

  const blockReason = getQuestionDeleteBlockReason(existing._count.snapshots);
  if (blockReason) {
    return fail(blockReason);
  }

  await db.$transaction(async (tx) => {
    await tx.question.delete({ where: { id: existing.id } });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "QUESTION_DELETED",
      entityType: "Question",
      entityId: existing.id,
      summary: `Menghapus pertanyaan klausul ${existing.clause.code}: ${existing.text.slice(0, 80)}`,
    });
  });

  revalidatePath("/admin/questions");
  revalidatePath("/admin/standards");
  return ok({ id: existing.id });
}

export async function bulkDeleteQuestionsAction(
  input: unknown
): Promise<ActionResult<{ deletedCount: number; skippedUsedCount: number }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = bulkDeleteQuestionsSchema.safeParse(input);
  if (!parsed.success) {
    return fail(
      parsed.error.issues[0]?.message ?? "Permintaan hapus massal tidak valid."
    );
  }

  const data = parsed.data;
  let deletableIds: string[] = [];
  let skippedUsedCount = 0;

  if (data.mode === "SELECTED") {
    const uniqueIds = Array.from(new Set(data.ids));
    if (uniqueIds.length === 0) {
      return fail("Pilih minimal satu pertanyaan untuk dihapus.");
    }

    const found = await db.question.findMany({
      where: { id: { in: uniqueIds } },
      select: {
        id: true,
        _count: { select: { snapshots: true } },
      },
    });

    const partitioned = partitionQuestionsForDelete(
      found.map((q) => ({ id: q.id, snapshotsCount: q._count.snapshots }))
    );
    deletableIds = partitioned.deletableIds;
    skippedUsedCount = partitioned.usedIds.length;

    if (deletableIds.length === 0) {
      return fail(
        "Semua pertanyaan yang dipilih sudah pernah dipakai pada periode/assessment sehingga tidak dapat dihapus. Gunakan Arsipkan sebagai gantinya."
      );
    }
  } else {
    const filterWhere = buildQuestionFilterWhere({
      standardId: data.standardId || undefined,
      categoryId: data.categoryId || undefined,
      orgUnitId: data.orgUnitId || undefined,
      status: data.status,
      q: data.q,
    });

    const [unusedRows, usedCount] = await Promise.all([
      db.question.findMany({
        where: { AND: [filterWhere, { snapshots: { none: {} } }] },
        select: { id: true },
      }),
      db.question.count({
        where: { AND: [filterWhere, { snapshots: { some: {} } }] },
      }),
    ]);

    deletableIds = unusedRows.map((r) => r.id);
    skippedUsedCount = usedCount;

    if (deletableIds.length === 0) {
      return fail(
        usedCount > 0
          ? `Tidak ada pertanyaan yang bisa dihapus permanen (${usedCount} pertanyaan pada filter ini sudah dipakai pada assessment).`
          : "Tidak ada pertanyaan yang cocok dengan filter untuk dihapus."
      );
    }
  }

  const deletedCount = await db.$transaction(async (tx) => {
    const result = await tx.question.deleteMany({
      where: {
        id: { in: deletableIds },
        snapshots: { none: {} },
      },
    });

    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "QUESTIONS_BULK_DELETED",
      entityType: "Question",
      entityId: deletableIds[0] ?? "bulk",
      summary: `Menghapus massal ${result.count} pertanyaan (${skippedUsedCount} pertanyaan terpakai dilewati)`,
      metadata: {
        mode: data.mode,
        deletedCount: result.count,
        skippedUsedCount,
      },
    });

    return result.count;
  });

  revalidatePath("/admin/questions");
  revalidatePath("/admin/standards");
  return ok({ deletedCount, skippedUsedCount });
}

const IMPORT_BATCH_SIZE = 500;
const IMPORT_UPDATE_CONCURRENCY = 20;

async function insertInChunks<T>(
  items: T[],
  insertFn: (batch: T[]) => Promise<unknown>
) {
  for (let offset = 0; offset < items.length; offset += IMPORT_BATCH_SIZE) {
    await insertFn(items.slice(offset, offset + IMPORT_BATCH_SIZE));
  }
}

async function runUpdatesInChunks<T>(
  items: T[],
  updateFn: (item: T) => Promise<unknown>
) {
  for (let offset = 0; offset < items.length; offset += IMPORT_UPDATE_CONCURRENCY) {
    await Promise.all(
      items.slice(offset, offset + IMPORT_UPDATE_CONCURRENCY).map(updateFn)
    );
  }
}

async function loadStandardImportSnapshot(
  client: Prisma.TransactionClient | typeof db,
  standardId: string
) {
  const [existingCategories, existingClauses, rawQuestions] = await Promise.all([
    client.category.findMany({
      where: { standardId },
      select: { id: true, name: true, code: true, sortOrder: true },
    }),
    client.clause.findMany({
      where: { standardId },
      select: { id: true, code: true, title: true, sortOrder: true },
    }),
    client.question.findMany({
      where: { standardId, status: "ACTIVE" },
      select: {
        id: true,
        categoryId: true,
        clauseId: true,
        text: true,
        weight: true,
        evidenceGuidance: true,
        allowNa: true,
        allUnits: true,
        targets: { select: { orgUnitId: true } },
        options: {
          where: { status: "ACTIVE" },
          orderBy: { sortOrder: "asc" },
          select: { label: true, score: true, sortOrder: true },
        },
      },
    }),
  ]);

  const existingQuestions: ExistingQuestionSnapshot[] = rawQuestions.map((q) => ({
    id: q.id,
    categoryId: q.categoryId,
    clauseId: q.clauseId,
    text: q.text,
    weight: q.weight,
    evidenceGuidance: q.evidenceGuidance,
    allowNa: q.allowNa,
    allUnits: q.allUnits,
    targetOrgUnitIds: q.targets.map((t) => t.orgUnitId),
    options: q.options,
  }));

  return { existingCategories, existingClauses, existingQuestions };
}

export async function previewExcelImportAction(
  formData: FormData
): Promise<ActionResult<ExcelImportPreview>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const standardId = String(formData.get("standardId") ?? "").trim();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return fail("Pilih berkas Excel (.xlsx) terlebih dahulu.");
  }
  if (!file.name.toLowerCase().endsWith(".xlsx")) {
    return fail("Format berkas harus .xlsx.");
  }
  if (file.size > 20 * 1024 * 1024) {
    return fail("Ukuran berkas maksimal 20 MB.");
  }

  try {
    const [buffer, auditableUnits] = await Promise.all([
      file.arrayBuffer(),
      db.orgUnit.findMany({
        where: { isAuditable: true },
        select: { id: true, code: true },
      }),
    ]);
    const preview = await parseQuestionWorkbook(buffer, {
      knownUnitCodes: auditableUnits.map((u) => u.code),
    });

    if (standardId && preview.validRows.length > 0) {
      const snapshot = await loadStandardImportSnapshot(db, standardId);
      const unitByCode = new Map(
        auditableUnits.map((u) => [u.code.toUpperCase(), u.id])
      );
      const plan = buildExcelImportBatchPlan({
        standardId,
        adminId: admin.id,
        validRows: preview.validRows,
        existingCategories: snapshot.existingCategories,
        existingClauses: snapshot.existingClauses,
        existingQuestions: snapshot.existingQuestions,
        unitByCode,
        generateId: randomUUID,
      });

      preview.importSummary = {
        newCategoriesCount: plan.newCategories.length,
        newClausesCount: plan.newClauses.length,
        updatedClausesCount: plan.clauseUpdates.length,
        newQuestionsCount: plan.newQuestions.length,
        updatedQuestionsCount: plan.updatedQuestions.length,
        skippedDuplicateCount: plan.skippedDuplicateCount,
      };
    }

    return ok(preview);
  } catch (err) {
    return fail(
      err instanceof Error ? err.message : "Berkas Excel gagal dibaca."
    );
  }
}

export async function commitExcelImportAction(
  formData: FormData
): Promise<
  ActionResult<{
    importedCount: number;
    updatedCount: number;
    skippedDuplicateCount: number;
    updatedClausesCount: number;
    skippedIssueCount: number;
    unknownDepartments: string[];
  }>
> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const standardId = String(formData.get("standardId") ?? "").trim();
  const file = formData.get("file");

  if (!standardId) {
    return fail("Pilih standar ISO tujuan terlebih dahulu.");
  }
  if (!(file instanceof File) || file.size === 0) {
    return fail("Pilih berkas Excel (.xlsx) terlebih dahulu.");
  }

  const standard = await db.isoStandard.findUnique({ where: { id: standardId } });
  if (!standard) {
    return fail("Standar ISO tujuan tidak ditemukan.");
  }

  const allUnits = await db.orgUnit.findMany({
    where: { isAuditable: true },
    select: { id: true, code: true },
  });
  const unitByCode = new Map(
    allUnits.map((u) => [u.code.toUpperCase(), u.id])
  );

  let preview: ExcelImportPreview;
  try {
    preview = await parseQuestionWorkbook(await file.arrayBuffer(), {
      knownUnitCodes: allUnits.map((u) => u.code),
    });
  } catch (err) {
    return fail(err instanceof Error ? err.message : "Berkas Excel gagal dibaca.");
  }

  if (preview.validRows.length === 0) {
    return fail("Tidak ada baris pertanyaan valid yang dapat diimpor.");
  }

  try {
    const result = await db.$transaction(
      async (tx) => {
        const snapshot = await loadStandardImportSnapshot(tx, standardId);

        const plan = buildExcelImportBatchPlan({
          standardId,
          adminId: admin.id,
          validRows: preview.validRows,
          existingCategories: snapshot.existingCategories,
          existingClauses: snapshot.existingClauses,
          existingQuestions: snapshot.existingQuestions,
          unitByCode,
          generateId: randomUUID,
        });

        await insertInChunks(plan.newCategories, (batch) =>
          tx.category.createMany({ data: batch })
        );
        await insertInChunks(plan.newClauses, (batch) =>
          tx.clause.createMany({ data: batch })
        );
        await runUpdatesInChunks(plan.clauseUpdates, (clause) =>
          tx.clause.update({
            where: { id: clause.id },
            data: { title: clause.title },
          })
        );
        await insertInChunks(plan.newQuestions, (batch) =>
          tx.question.createMany({ data: batch })
        );
        await insertInChunks(plan.newOptions, (batch) =>
          tx.questionOption.createMany({ data: batch })
        );
        await insertInChunks(plan.newTargets, (batch) =>
          tx.questionTargetUnit.createMany({ data: batch })
        );

        if (plan.updatedQuestions.length > 0) {
          const optionChangedQuestionIds = plan.updatedQuestions
            .filter((q) => q.optionsChanged)
            .map((q) => q.id);
          if (optionChangedQuestionIds.length > 0) {
            await tx.questionOption.deleteMany({
              where: { questionId: { in: optionChangedQuestionIds } },
            });
            await insertInChunks(plan.replacementOptions, (batch) =>
              tx.questionOption.createMany({ data: batch })
            );
          }

          await runUpdatesInChunks(plan.updatedQuestions, (question) =>
            tx.question.update({
              where: { id: question.id },
              data: {
                categoryId: question.categoryId,
                text: question.text,
                weight: question.weight,
                evidenceGuidance: question.evidenceGuidance,
                allowNa: question.allowNa,
              },
            })
          );
        }

        const importedCount = plan.newQuestions.length;
        const updatedCount = plan.updatedQuestions.length;
        const updatedClausesCount = plan.clauseUpdates.length;
        const skippedDuplicateCount = plan.skippedDuplicateCount;

        await recordAuditLog(tx, {
          actorId: admin.id,
          actorEmail: admin.email,
          action: "QUESTIONS_IMPORTED_EXCEL",
          entityType: "IsoStandard",
          entityId: standardId,
          summary: `Impor Excel ke ${standard.code} dari '${preview.sheetName}': ${importedCount} soal baru, ${updatedCount} soal diperbarui, ${skippedDuplicateCount} soal sama dilewati, ${updatedClausesCount} judul klausul diperbarui (${preview.issues.length} baris tidak lengkap dilewati)`,
          metadata: {
            sheetName: preview.sheetName,
            importedCount,
            updatedCount,
            skippedDuplicateCount,
            updatedClausesCount,
            skippedIssueCount: preview.issues.length,
            unknownDepartments: plan.unknownDepartments,
          },
        });

        return {
          importedCount,
          updatedCount,
          skippedDuplicateCount,
          updatedClausesCount,
          unknownDepartments: plan.unknownDepartments,
        };
      },
      // Beri ruang waktu lebih longgar untuk jaringan DB cloud selain batching createMany.
      { maxWait: 10_000, timeout: 60_000 }
    );

    revalidatePath("/admin/questions");
    revalidatePath("/admin/standards");
    return ok({
      importedCount: result.importedCount,
      updatedCount: result.updatedCount,
      skippedDuplicateCount: result.skippedDuplicateCount,
      updatedClausesCount: result.updatedClausesCount,
      skippedIssueCount: preview.issues.length,
      unknownDepartments: result.unknownDepartments,
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2028"
    ) {
      return fail(
        "Waktu penyimpanan impor habis sebelum selesai. Silakan coba lagi atau pecah berkas menjadi beberapa bagian."
      );
    }
    return fail("Gagal menyimpan data impor ke basis data. Silakan coba lagi.");
  }
}

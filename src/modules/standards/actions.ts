"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/rbac";
import { recordAuditLog } from "@/modules/audit-log";
import {
  getCategoryDeleteBlockReason,
  getClauseDeleteBlockReason,
  getStandardDeleteBlockReason,
  partitionClausesForDelete,
} from "./delete-guard";
import {
  bulkDeleteClausesSchema,
  createCategorySchema,
  createClauseSchema,
  createStandardSchema,
  deleteStandardEntitySchema,
  updateAppSettingSchema,
  updateCategorySchema,
  updateClauseSchema,
  updateFindingStatusConfigSchema,
  updateStandardSchema,
} from "./schema";

async function requireAdminSession() {
  const user = await getCurrentUser();
  if (!user || !user.isAdmin) {
    return null;
  }
  return user;
}

export async function createStandardAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak: hanya Admin yang dapat menambah standar.");

  const parsed = createStandardSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian standar tidak valid.");
  }

  const existing = await db.isoStandard.findUnique({
    where: { code: parsed.data.code },
  });
  if (existing) {
    return fail(`Kode standar ${parsed.data.code} sudah digunakan.`);
  }

  const created = await db.$transaction(async (tx) => {
    const row = await tx.isoStandard.create({
      data: {
        code: parsed.data.code,
        name: parsed.data.name,
        version: parsed.data.version,
        description: parsed.data.description || null,
        createdById: admin.id,
      },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "STANDARD_CREATED",
      entityType: "IsoStandard",
      entityId: row.id,
      summary: `Menambah standar ISO ${row.code} (${row.name})`,
    });
    return row;
  });

  revalidatePath("/admin/standards");
  revalidatePath("/admin/questions");
  return ok({ id: created.id });
}

export async function updateStandardAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = updateStandardSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian standar tidak valid.");
  }

  const existing = await db.isoStandard.findUnique({ where: { id: parsed.data.id } });
  if (!existing) return fail("Standar tidak ditemukan.");

  if (parsed.data.code !== existing.code) {
    const duplicate = await db.isoStandard.findUnique({
      where: { code: parsed.data.code },
    });
    if (duplicate) {
      return fail(`Kode standar ${parsed.data.code} sudah digunakan.`);
    }
  }

  await db.$transaction(async (tx) => {
    await tx.isoStandard.update({
      where: { id: parsed.data.id },
      data: {
        code: parsed.data.code,
        name: parsed.data.name,
        version: parsed.data.version,
        description: parsed.data.description || null,
        isActive: parsed.data.isActive,
      },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "STANDARD_UPDATED",
      entityType: "IsoStandard",
      entityId: parsed.data.id,
      summary: `Memperbarui standar ISO ${parsed.data.code} (${parsed.data.version}, aktif: ${parsed.data.isActive ? "ya" : "tidak"})`,
    });
  });

  revalidatePath("/admin/standards");
  revalidatePath("/admin/questions");
  revalidatePath("/admin/periods");
  revalidatePath("/dashboard");
  return ok({ id: parsed.data.id });
}

export async function deleteStandardAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = deleteStandardEntitySchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "ID standar tidak valid.");
  }

  const existing = await db.isoStandard.findUnique({
    where: { id: parsed.data.id },
    include: {
      _count: {
        select: {
          categories: true,
          clauses: true,
          questions: true,
          assessments: true,
          periodStandards: true,
        },
      },
    },
  });
  if (!existing) return fail("Standar tidak ditemukan.");

  const blockReason = getStandardDeleteBlockReason({
    categoriesCount: existing._count.categories,
    clausesCount: existing._count.clauses,
    questionsCount: existing._count.questions,
    assessmentsCount: existing._count.assessments,
    periodStandardsCount: existing._count.periodStandards,
  });
  if (blockReason) return fail(blockReason);

  await db.$transaction(async (tx) => {
    await tx.isoStandard.delete({ where: { id: existing.id } });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "STANDARD_DELETED",
      entityType: "IsoStandard",
      entityId: existing.id,
      summary: `Menghapus standar ISO ${existing.code} (${existing.version})`,
    });
  });

  revalidatePath("/admin/standards");
  revalidatePath("/admin/questions");
  revalidatePath("/admin/periods");
  revalidatePath("/dashboard");
  return ok({ id: existing.id });
}

export async function createCategoryAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = createCategorySchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian kategori tidak valid.");
  }

  const duplicate = await db.category.findUnique({
    where: {
      standardId_code: {
        standardId: parsed.data.standardId,
        code: parsed.data.code,
      },
    },
  });
  if (duplicate) {
    return fail(`Kode kategori ${parsed.data.code} sudah ada pada standar ini.`);
  }

  const created = await db.$transaction(async (tx) => {
    const row = await tx.category.create({
      data: {
        standardId: parsed.data.standardId,
        code: parsed.data.code,
        name: parsed.data.name,
        sortOrder: parsed.data.sortOrder,
        createdById: admin.id,
      },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "CATEGORY_CREATED",
      entityType: "Category",
      entityId: row.id,
      summary: `Menambah kategori ${row.code} - ${row.name}`,
    });
    return row;
  });

  revalidatePath("/admin/standards");
  revalidatePath("/admin/questions");
  return ok({ id: created.id });
}

export async function updateCategoryAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = updateCategorySchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian kategori tidak valid.");
  }

  const existing = await db.category.findUnique({
    where: { id: parsed.data.id },
  });
  if (!existing) return fail("Kategori tidak ditemukan.");

  if (parsed.data.code !== existing.code) {
    const duplicate = await db.category.findUnique({
      where: {
        standardId_code: {
          standardId: existing.standardId,
          code: parsed.data.code,
        },
      },
    });
    if (duplicate) {
      return fail(
        `Kode kategori ${parsed.data.code} sudah ada pada standar ini.`
      );
    }
  }

  await db.$transaction(async (tx) => {
    await tx.category.update({
      where: { id: parsed.data.id },
      data: {
        code: parsed.data.code,
        name: parsed.data.name,
        sortOrder: parsed.data.sortOrder,
        status: parsed.data.status,
      },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "CATEGORY_UPDATED",
      entityType: "Category",
      entityId: parsed.data.id,
      summary: `Memperbarui kategori ${parsed.data.code} - ${parsed.data.name} (${parsed.data.status})`,
    });
  });

  revalidatePath("/admin/standards");
  revalidatePath("/admin/questions");
  revalidatePath("/admin/periods");
  revalidatePath("/dashboard");
  return ok({ id: parsed.data.id });
}

export async function deleteCategoryAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = deleteStandardEntitySchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "ID kategori tidak valid.");
  }

  const existing = await db.category.findUnique({
    where: { id: parsed.data.id },
    include: {
      _count: { select: { clauses: true, questions: true } },
    },
  });
  if (!existing) return fail("Kategori tidak ditemukan.");

  const blockReason = getCategoryDeleteBlockReason({
    clausesCount: existing._count.clauses,
    questionsCount: existing._count.questions,
  });
  if (blockReason) return fail(blockReason);

  await db.$transaction(async (tx) => {
    await tx.category.delete({ where: { id: existing.id } });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "CATEGORY_DELETED",
      entityType: "Category",
      entityId: existing.id,
      summary: `Menghapus kategori ${existing.code} - ${existing.name}`,
    });
  });

  revalidatePath("/admin/standards");
  revalidatePath("/admin/questions");
  revalidatePath("/admin/periods");
  revalidatePath("/dashboard");
  return ok({ id: existing.id });
}

export async function createClauseAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = createClauseSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian klausul tidak valid.");
  }

  const duplicate = await db.clause.findUnique({
    where: {
      standardId_code: {
        standardId: parsed.data.standardId,
        code: parsed.data.code,
      },
    },
  });
  if (duplicate) {
    return fail(`Nomor klausul ${parsed.data.code} sudah terdaftar pada standar ini.`);
  }

  const created = await db.$transaction(async (tx) => {
    const row = await tx.clause.create({
      data: {
        standardId: parsed.data.standardId,
        categoryId: parsed.data.categoryId,
        parentId: parsed.data.parentId || null,
        code: parsed.data.code,
        title: parsed.data.title,
        sortOrder: parsed.data.sortOrder,
        createdById: admin.id,
      },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "CLAUSE_CREATED",
      entityType: "Clause",
      entityId: row.id,
      summary: `Menambah klausul ${row.code} - ${row.title}`,
    });
    return row;
  });

  revalidatePath("/admin/standards");
  revalidatePath("/admin/questions");
  return ok({ id: created.id });
}

export async function updateClauseAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = updateClauseSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian klausul tidak valid.");
  }

  if (parsed.data.parentId === parsed.data.id) {
    return fail("Klausul tidak dapat menjadi induk bagi dirinya sendiri.");
  }

  const existing = await db.clause.findUnique({
    where: { id: parsed.data.id },
  });
  if (!existing) return fail("Klausul tidak ditemukan.");

  const targetCategory = await db.category.findFirst({
    where: {
      id: parsed.data.categoryId,
      standardId: existing.standardId,
    },
    select: { id: true },
  });
  if (!targetCategory) {
    return fail("Kategori tujuan tidak valid untuk standar ini.");
  }

  if (parsed.data.code !== existing.code) {
    const duplicate = await db.clause.findUnique({
      where: {
        standardId_code: {
          standardId: existing.standardId,
          code: parsed.data.code,
        },
      },
    });
    if (duplicate) {
      return fail(
        `Nomor klausul ${parsed.data.code} sudah terdaftar pada standar ini.`
      );
    }
  }

  if (parsed.data.parentId) {
    // Cegah siklus hierarki induk klausul dan pastikan induk berada pada standar yang sama
    const allClauses = await db.clause.findMany({
      where: { standardId: existing.standardId },
      select: { id: true, parentId: true },
    });
    const parentLookup = new Map(allClauses.map((c) => [c.id, c.parentId]));
    if (!parentLookup.has(parsed.data.parentId)) {
      return fail("Induk klausul tidak ditemukan pada standar ini.");
    }
    let cursor: string | null | undefined = parsed.data.parentId;
    const seen = new Set<string>();
    while (cursor) {
      if (cursor === existing.id) {
        return fail("Induk klausul tidak boleh merujuk ke sub-klausulnya sendiri.");
      }
      if (seen.has(cursor)) break;
      seen.add(cursor);
      cursor = parentLookup.get(cursor);
    }
  }

  await db.$transaction(async (tx) => {
    await tx.clause.update({
      where: { id: parsed.data.id },
      data: {
        categoryId: parsed.data.categoryId,
        parentId: parsed.data.parentId || null,
        code: parsed.data.code,
        title: parsed.data.title,
        sortOrder: parsed.data.sortOrder,
        status: parsed.data.status,
      },
    });

    let syncedQuestionsCount = 0;
    if (parsed.data.categoryId !== existing.categoryId) {
      const synced = await tx.question.updateMany({
        where: { clauseId: existing.id },
        data: { categoryId: parsed.data.categoryId },
      });
      syncedQuestionsCount = synced.count;
    }

    const syncNote =
      syncedQuestionsCount > 0
        ? `, ${syncedQuestionsCount} pertanyaan disinkronkan ke kategori baru`
        : "";

    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "CLAUSE_UPDATED",
      entityType: "Clause",
      entityId: parsed.data.id,
      summary: `Memperbarui klausul ${parsed.data.code} - ${parsed.data.title} (${parsed.data.status}${syncNote})`,
    });
  });

  revalidatePath("/admin/standards");
  revalidatePath("/admin/questions");
  revalidatePath("/admin/periods");
  revalidatePath("/dashboard");
  return ok({ id: parsed.data.id });
}

export async function deleteClauseAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = deleteStandardEntitySchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "ID klausul tidak valid.");
  }

  const existing = await db.clause.findUnique({
    where: { id: parsed.data.id },
    include: {
      _count: { select: { children: true, questions: true } },
    },
  });
  if (!existing) return fail("Klausul tidak ditemukan.");

  const blockReason = getClauseDeleteBlockReason({
    childrenCount: existing._count.children,
    questionsCount: existing._count.questions,
  });
  if (blockReason) return fail(blockReason);

  await db.$transaction(async (tx) => {
    await tx.clause.delete({ where: { id: existing.id } });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "CLAUSE_DELETED",
      entityType: "Clause",
      entityId: existing.id,
      summary: `Menghapus klausul ${existing.code} - ${existing.title}`,
    });
  });

  revalidatePath("/admin/standards");
  revalidatePath("/admin/questions");
  revalidatePath("/admin/periods");
  revalidatePath("/dashboard");
  return ok({ id: existing.id });
}

export async function bulkDeleteClausesAction(
  input: unknown
): Promise<ActionResult<{ deletedCount: number; skippedUsedCount: number }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = bulkDeleteClausesSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Pilihan klausul tidak valid.");
  }

  const requestedIds = Array.from(new Set(parsed.data.ids));

  const { deletedCount, skippedUsedCount } = await db.$transaction(async (tx) => {
    let remainingIds = [...requestedIds];
    let totalDeleted = 0;
    const deletedCodes: string[] = [];

    // Hapus mulai dari klausul tanpa anak agar pemilihan induk+anak sekaligus tetap bersih.
    for (let pass = 0; pass < 6 && remainingIds.length > 0; pass += 1) {
      const candidates = await tx.clause.findMany({
        where: { id: { in: remainingIds } },
        select: {
          id: true,
          code: true,
          _count: { select: { children: true, questions: true } },
        },
      });
      if (candidates.length === 0) {
        remainingIds = [];
        break;
      }

      const { deletableIds, usedIds } = partitionClausesForDelete(
        candidates.map((c) => ({
          id: c.id,
          childrenCount: c._count.children,
          questionsCount: c._count.questions,
        }))
      );

      if (deletableIds.length === 0) {
        remainingIds = usedIds;
        break;
      }

      await tx.clause.deleteMany({
        where: { id: { in: deletableIds } },
      });

      const codeMap = new Map(candidates.map((c) => [c.id, c.code]));
      for (const id of deletableIds) {
        const code = codeMap.get(id);
        if (code) deletedCodes.push(code);
      }

      totalDeleted += deletableIds.length;
      remainingIds = usedIds;
    }

    const skipped = remainingIds.length;

    if (totalDeleted > 0) {
      await recordAuditLog(tx, {
        actorId: admin.id,
        actorEmail: admin.email,
        action: "CLAUSES_BULK_DELETED",
        entityType: "Clause",
        entityId: "bulk",
        summary: `Menghapus massal ${totalDeleted} klausul (${skipped} klausul terpakai dilewati)`,
        metadata: {
          deletedCount: totalDeleted,
          skippedUsedCount: skipped,
          deletedCodes: deletedCodes.slice(0, 50),
        },
      });
    }

    return { deletedCount: totalDeleted, skippedUsedCount: skipped };
  });

  if (deletedCount === 0) {
    return fail(
      "Tidak ada klausul terpilih yang dapat dihapus karena masih memiliki sub-klausul atau pertanyaan."
    );
  }

  revalidatePath("/admin/standards");
  revalidatePath("/admin/questions");
  revalidatePath("/admin/periods");
  revalidatePath("/dashboard");
  return ok({ deletedCount, skippedUsedCount });
}

export async function updateFindingStatusConfigAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = updateFindingStatusConfigSchema.safeParse(input);
  if (!parsed.success) {
    return fail(
      parsed.error.issues[0]?.message ?? "Isian kriteria temuan tidak valid."
    );
  }

  await db.$transaction(async (tx) => {
    const updated = await tx.findingStatusConfig.update({
      where: { id: parsed.data.id },
      data: {
        label: parsed.data.label,
        point: parsed.data.point,
        definition: parsed.data.definition,
        requiredAction: parsed.data.requiredAction,
        requiresNca: parsed.data.requiresNca,
        requiresReAudit: parsed.data.requiresReAudit,
      },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "FINDING_STATUS_CONFIG_UPDATED",
      entityType: "FindingStatusConfig",
      entityId: updated.id,
      summary: `Memperbarui kriteria temuan ${updated.code}: label '${updated.label}', poin ${updated.point}`,
    });
  });

  revalidatePath("/admin/finding-criteria");
  revalidatePath("/admin/standards");
  revalidatePath("/findings");
  return ok({ id: parsed.data.id });
}

export async function updateAppSettingAction(
  input: unknown
): Promise<ActionResult<{ key: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = updateAppSettingSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Pengaturan tidak valid.");
  }

  if (parsed.data.key === "findings.majorReAuditDays") {
    const num = Number(parsed.data.value);
    if (!Number.isInteger(num) || num < 1 || num > 365) {
      return fail("Nilai harus berupa bilangan bulat antara 1 sampai 365.");
    }
  }

  if (parsed.data.key === "evidence.maxFileSizeMb") {
    const num = Number(parsed.data.value);
    if (!Number.isInteger(num) || num < 1 || num > 100) {
      return fail("Batas ukuran berkas evidence harus bilangan bulat antara 1 sampai 100 MB.");
    }
  }

  await db.$transaction(async (tx) => {
    const row = await tx.appSetting.update({
      where: { key: parsed.data.key },
      data: { value: parsed.data.value },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "APP_SETTING_UPDATED",
      entityType: "AppSetting",
      entityId: row.id,
      summary: `Mengubah pengaturan ${row.key} menjadi ${row.value}`,
    });
  });

  revalidatePath("/admin/settings");
  revalidatePath("/admin/standards");
  revalidatePath("/assessments", "layout");
  revalidatePath("/findings");
  return ok({ key: parsed.data.key });
}

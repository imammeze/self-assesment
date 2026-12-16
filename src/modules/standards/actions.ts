"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { getCurrentUser } from "@/lib/rbac";
import { recordAuditLog } from "@/modules/audit-log";
import {
  createCategorySchema,
  createClauseSchema,
  createStandardSchema,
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
      summary: `Memperbarui standar ISO ${parsed.data.code} (aktif: ${parsed.data.isActive ? "ya" : "tidak"})`,
    });
  });

  revalidatePath("/admin/standards");
  revalidatePath("/admin/questions");
  return ok({ id: parsed.data.id });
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
  return ok({ id: parsed.data.id });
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
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "CLAUSE_UPDATED",
      entityType: "Clause",
      entityId: parsed.data.id,
      summary: `Memperbarui klausul ${parsed.data.code} (${parsed.data.status})`,
    });
  });

  revalidatePath("/admin/standards");
  revalidatePath("/admin/questions");
  return ok({ id: parsed.data.id });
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

  if (
    parsed.data.key === "findings.majorReAuditDays" ||
    parsed.data.key === "evidence.maxFileSizeMb"
  ) {
    const num = Number(parsed.data.value);
    if (!Number.isInteger(num) || num < 1 || num > 365) {
      return fail("Nilai harus berupa bilangan bulat antara 1 sampai 365.");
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
  return ok({ key: parsed.data.key });
}

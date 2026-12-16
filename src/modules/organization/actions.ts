"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import type { OrgUnitTypeKey } from "@/lib/labels";
import { getCurrentUser } from "@/lib/rbac";
import { recordAuditLog } from "@/modules/audit-log";
import { getOrgUnitDeleteBlockReason } from "./hierarchy";
import {
  createOrgUnitSchema,
  deleteOrgUnitSchema,
  toggleOrgUnitFlagSchema,
  updateOrgUnitSchema,
} from "./schema";

async function requireAdminSession() {
  const user = await getCurrentUser();
  if (!user || !user.isAdmin) return null;
  return user;
}

function revalidateOrgPaths() {
  revalidatePath("/admin/organization");
  revalidatePath("/admin/users");
  revalidatePath("/admin/questions");
  revalidatePath("/admin/periods");
}

async function validateParentRelation(
  type: OrgUnitTypeKey,
  resolvedParentId: string | null,
  selfId?: string
): Promise<string | null> {
  if (!resolvedParentId) return null;
  if (selfId && resolvedParentId === selfId) {
    return "Unit tidak dapat menjadi induk bagi dirinya sendiri.";
  }

  const parent = await db.orgUnit.findUnique({
    where: { id: resolvedParentId },
    select: { id: true, type: true },
  });
  if (!parent) {
    return "Unit induk yang dipilih tidak ditemukan.";
  }
  if (type === "DIVISION" && parent.type !== "DIRECTORATE") {
    return "Induk untuk Divisi harus berupa Direktorat atau dikosongkan.";
  }
  if (type === "DEPARTMENT" && parent.type === "DEPARTMENT") {
    return "Induk untuk Departemen hanya boleh Direktorat, Divisi, atau dikosongkan.";
  }
  return null;
}

export async function createOrgUnitAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = createOrgUnitSchema.safeParse(input);
  if (!parsed.success) {
    return fail(
      parsed.error.issues[0]?.message ?? "Isian unit organisasi tidak valid."
    );
  }

  const { type, parentId, code, name, isAuditable } = parsed.data;
  const resolvedParentId =
    type === "DIRECTORATE" ? null : parentId?.trim() || null;

  const parentError = await validateParentRelation(type, resolvedParentId);
  if (parentError) return fail(parentError);

  const exists = await db.orgUnit.findUnique({ where: { code } });
  if (exists) return fail(`Kode unit ${code} sudah digunakan.`);

  const created = await db.$transaction(async (tx) => {
    const row = await tx.orgUnit.create({
      data: {
        type,
        parentId: resolvedParentId,
        code,
        name,
        isAuditable,
        createdById: admin.id,
      },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "ORG_UNIT_CREATED",
      entityType: "OrgUnit",
      entityId: row.id,
      summary: `Menambah unit ${row.type} ${row.code} - ${row.name} (auditee: ${row.isAuditable ? "ya" : "tidak"})`,
    });
    return row;
  });

  revalidateOrgPaths();
  return ok({ id: created.id });
}

export async function updateOrgUnitAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = updateOrgUnitSchema.safeParse(input);
  if (!parsed.success) {
    return fail(
      parsed.error.issues[0]?.message ?? "Isian perubahan unit tidak valid."
    );
  }

  const { id, type, parentId, code, name, isAuditable } = parsed.data;
  const existing = await db.orgUnit.findUnique({
    where: { id },
    include: {
      children: { select: { id: true, type: true } },
    },
  });
  if (!existing) {
    return fail("Unit organisasi tidak ditemukan.");
  }

  if (existing.children.length > 0) {
    if (type === "DEPARTMENT") {
      return fail(
        "Unit yang masih memiliki sub-unit tidak dapat diubah tingkatnya menjadi Departemen."
      );
    }
    if (
      type === "DIVISION" &&
      existing.children.some((child) => child.type !== "DEPARTMENT")
    ) {
      return fail("Divisi hanya boleh membawahi unit bertipe Departemen.");
    }
  }

  const resolvedParentId =
    type === "DIRECTORATE" ? null : parentId?.trim() || null;

  const parentError = await validateParentRelation(
    type,
    resolvedParentId,
    existing.id
  );
  if (parentError) return fail(parentError);

  const duplicateCode = await db.orgUnit.findFirst({
    where: { code, id: { not: existing.id } },
    select: { id: true },
  });
  if (duplicateCode) {
    return fail(`Kode unit ${code} sudah digunakan unit lain.`);
  }

  await db.$transaction(async (tx) => {
    const updated = await tx.orgUnit.update({
      where: { id: existing.id },
      data: {
        type,
        parentId: resolvedParentId,
        code,
        name,
        isAuditable,
      },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "ORG_UNIT_UPDATED",
      entityType: "OrgUnit",
      entityId: updated.id,
      summary: `Memperbarui unit ${existing.code} menjadi ${updated.type} ${updated.code} - ${updated.name} (auditee: ${updated.isAuditable ? "ya" : "tidak"})`,
    });
  });

  revalidateOrgPaths();
  return ok({ id: existing.id });
}

export async function deleteOrgUnitAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = deleteOrgUnitSchema.safeParse(input);
  if (!parsed.success) return fail("ID unit organisasi tidak valid.");

  const existing = await db.orgUnit.findUnique({
    where: { id: parsed.data.id },
    select: {
      id: true,
      type: true,
      code: true,
      name: true,
      _count: {
        select: {
          children: true,
          assessments: true,
          auditees: true,
          questionTargets: true,
        },
      },
    },
  });

  if (!existing) {
    return fail("Unit organisasi tidak ditemukan.");
  }

  const blockReason = getOrgUnitDeleteBlockReason(existing._count);
  if (blockReason) {
    return fail(blockReason);
  }

  await db.$transaction(async (tx) => {
    await tx.orgUnit.delete({ where: { id: existing.id } });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "ORG_UNIT_DELETED",
      entityType: "OrgUnit",
      entityId: existing.id,
      summary: `Menghapus unit ${existing.type} ${existing.code} - ${existing.name}`,
    });
  });

  revalidateOrgPaths();
  return ok({ id: existing.id });
}

export async function toggleOrgUnitActiveAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = toggleOrgUnitFlagSchema.safeParse(input);
  if (!parsed.success) return fail("Input tidak valid.");

  await db.$transaction(async (tx) => {
    const row = await tx.orgUnit.update({
      where: { id: parsed.data.id },
      data: { isActive: parsed.data.value },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "ORG_UNIT_STATUS_CHANGED",
      entityType: "OrgUnit",
      entityId: row.id,
      summary: `Mengubah status aktif ${row.type} ${row.code} menjadi ${row.isActive ? "aktif" : "nonaktif"}`,
    });
  });

  revalidateOrgPaths();
  return ok({ id: parsed.data.id });
}

export async function toggleOrgUnitAuditableAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = toggleOrgUnitFlagSchema.safeParse(input);
  if (!parsed.success) return fail("Input tidak valid.");

  await db.$transaction(async (tx) => {
    const row = await tx.orgUnit.update({
      where: { id: parsed.data.id },
      data: { isAuditable: parsed.data.value },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "ORG_UNIT_AUDITABLE_CHANGED",
      entityType: "OrgUnit",
      entityId: row.id,
      summary: `Mengubah status auditee ${row.type} ${row.code} menjadi ${row.isAuditable ? "diaudit" : "bukan auditee"}`,
    });
  });

  revalidateOrgPaths();
  return ok({ id: parsed.data.id });
}

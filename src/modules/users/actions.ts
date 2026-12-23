"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { generateSecureToken, hashPassword, hashToken } from "@/lib/auth";
import { getCurrentUser } from "@/lib/rbac";
import { recordAuditLog } from "@/modules/audit-log";
import { getUserDeleteBlockReason } from "./delete-guard";
import {
  createUserSchema,
  deleteUserSchema,
  issueResetLinkSchema,
  toggleUserActiveSchema,
  updateUserSchema,
} from "./schema";

async function requireAdminSession() {
  const user = await getCurrentUser();
  if (!user || !user.isAdmin) return null;
  return user;
}

export async function createUserAction(
  input: unknown
): Promise<ActionResult<{ id: string; setupPath: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = createUserSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian akun tidak valid.");
  }

  const { name, email, isAdmin, orgUnitIds, competencyStandardIds, initialPassword } =
    parsed.data;

  if (!isAdmin && orgUnitIds.length === 0 && competencyStandardIds.length === 0) {
    return fail(
      "Tetapkan minimal satu peran: Admin, unit Auditee, atau kompetensi standar Auditor."
    );
  }

  const duplicate = await db.user.findUnique({ where: { email } });
  if (duplicate) {
    return fail(`Email ${email} sudah terdaftar.`);
  }

  const rawPassword = initialPassword || generateSecureToken();
  const passwordHash = await hashPassword(rawPassword);
  const setupToken = generateSecureToken();
  const setupTokenHash = hashToken(setupToken);
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24);

  const created = await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name,
        email,
        passwordHash,
        isAdmin,
        mustChangePassword: !initialPassword,
        createdById: admin.id,
        orgUnits: {
          create: orgUnitIds.map((orgUnitId) => ({
            orgUnitId,
            createdById: admin.id,
          })),
        },
        competencies: {
          create: competencyStandardIds.map((standardId) => ({
            standardId,
            createdById: admin.id,
          })),
        },
        inviteTokens: {
          create: {
            tokenHash: setupTokenHash,
            expiresAt,
          },
        },
      },
    });

    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "USER_CREATED",
      entityType: "User",
      entityId: user.id,
      summary: `Membuat akun ${user.email} (Admin: ${isAdmin ? "ya" : "tidak"}, Unit auditee: ${orgUnitIds.length}, Kompetensi auditor: ${competencyStandardIds.length})`,
    });

    return user;
  });

  revalidatePath("/admin/users");
  return ok({
    id: created.id,
    setupPath: `/setup-password?token=${setupToken}`,
  });
}

export async function updateUserAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = updateUserSchema.safeParse(input);
  if (!parsed.success) {
    return fail(parsed.error.issues[0]?.message ?? "Isian pembaruan akun tidak valid.");
  }

  const { id, name, isAdmin, orgUnitIds, competencyStandardIds } = parsed.data;
  if (!isAdmin && orgUnitIds.length === 0 && competencyStandardIds.length === 0) {
    return fail(
      "Akun harus memiliki minimal satu peran: Admin, unit Auditee, atau kompetensi Auditor."
    );
  }

  if (id === admin.id && !isAdmin) {
    return fail("Anda tidak dapat mencabut hak Admin dari akun yang sedang Anda gunakan.");
  }

  await db.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({ where: { id } });
    if (!existing) {
      throw new Error("USER_NOT_FOUND");
    }

    await tx.user.update({
      where: { id },
      data: { name, isAdmin },
    });

    await tx.userOrgUnit.deleteMany({ where: { userId: id } });
    if (orgUnitIds.length > 0) {
      await tx.userOrgUnit.createMany({
        data: orgUnitIds.map((orgUnitId) => ({
          userId: id,
          orgUnitId,
          createdById: admin.id,
        })),
      });
    }

    await tx.auditorCompetency.deleteMany({ where: { userId: id } });
    if (competencyStandardIds.length > 0) {
      await tx.auditorCompetency.createMany({
        data: competencyStandardIds.map((standardId) => ({
          userId: id,
          standardId,
          createdById: admin.id,
        })),
      });
    }

    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "USER_ROLES_UPDATED",
      entityType: "User",
      entityId: id,
      summary: `Memperbarui peran akun ${existing.email} (Admin: ${isAdmin ? "ya" : "tidak"}, Unit auditee: ${orgUnitIds.length}, Kompetensi auditor: ${competencyStandardIds.length})`,
    });
  });

  revalidatePath("/admin/users");
  return ok({ id });
}

export async function toggleUserActiveAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = toggleUserActiveSchema.safeParse(input);
  if (!parsed.success) return fail("Input tidak valid.");

  if (parsed.data.id === admin.id && !parsed.data.isActive) {
    return fail("Anda tidak dapat menonaktifkan akun yang sedang Anda gunakan.");
  }

  await db.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: parsed.data.id },
      data: { isActive: parsed.data.isActive },
    });

    if (!parsed.data.isActive) {
      await tx.userSession.deleteMany({ where: { userId: user.id } });
    }

    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: parsed.data.isActive ? "USER_ACTIVATED" : "USER_DEACTIVATED",
      entityType: "User",
      entityId: user.id,
      summary: `${parsed.data.isActive ? "Mengaktifkan" : "Menonaktifkan"} akun ${user.email}`,
    });
  });

  revalidatePath("/admin/users");
  return ok({ id: parsed.data.id });
}

export async function issueResetLinkAction(
  input: unknown
): Promise<ActionResult<{ setupPath: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = issueResetLinkSchema.safeParse(input);
  if (!parsed.success) return fail("Input tidak valid.");

  const target = await db.user.findUnique({ where: { id: parsed.data.id } });
  if (!target) return fail("Akun tidak ditemukan.");

  const setupToken = generateSecureToken();
  const setupTokenHash = hashToken(setupToken);
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24);

  await db.$transaction(async (tx) => {
    await tx.passwordSetupToken.create({
      data: {
        userId: target.id,
        tokenHash: setupTokenHash,
        expiresAt,
      },
    });
    await recordAuditLog(tx, {
      actorId: admin.id,
      actorEmail: admin.email,
      action: "USER_RESET_LINK_ISSUED",
      entityType: "User",
      entityId: target.id,
      summary: `Menerbitkan tautan atur ulang kata sandi (24 jam) untuk ${target.email}`,
    });
  });

  return ok({ setupPath: `/setup-password?token=${setupToken}` });
}

export async function deleteUserAction(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const admin = await requireAdminSession();
  if (!admin) return fail("Akses ditolak.");

  const parsed = deleteUserSchema.safeParse(input);
  if (!parsed.success) return fail("ID akun tidak valid.");

  const targetId = parsed.data.id;

  const [
    target,
    activeAdminCount,
    answersCount,
    evidencesCount,
    findingsCount,
    findingProgressCount,
  ] = await Promise.all([
    db.user.findUnique({
      where: { id: targetId },
      select: {
        id: true,
        email: true,
        name: true,
        isAdmin: true,
        isActive: true,
        _count: {
          select: {
            auditorAssignments: true,
          },
        },
      },
    }),
    db.user.count({ where: { isAdmin: true, isActive: true } }),
    db.answer.count({
      where: { OR: [{ createdById: targetId }, { reviewedById: targetId }] },
    }),
    db.evidence.count({ where: { createdById: targetId } }),
    db.finding.count({
      where: { OR: [{ createdById: targetId }, { verifiedById: targetId }] },
    }),
    db.findingProgress.count({ where: { createdById: targetId } }),
  ]);

  if (!target) {
    return fail("Akun tidak ditemukan.");
  }

  const blockReason = getUserDeleteBlockReason({
    targetUserId: target.id,
    currentAdminId: admin.id,
    isTargetActiveAdmin: target.isAdmin && target.isActive,
    activeAdminCount,
    counts: {
      auditorAssignmentsCount: target._count.auditorAssignments,
      answersCount,
      evidencesCount,
      findingsCount,
      findingProgressCount,
    },
  });

  if (blockReason) {
    return fail(blockReason);
  }

  try {
    await db.$transaction(async (tx) => {
      await tx.user.delete({ where: { id: target.id } });
      await recordAuditLog(tx, {
        actorId: admin.id,
        actorEmail: admin.email,
        action: "USER_DELETED",
        entityType: "User",
        entityId: target.id,
        summary: `Menghapus akun ${target.email} (${target.name})`,
      });
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2003") {
        return fail(
          "Akun masih terhubung dengan data audit sehingga tidak dapat dihapus. Gunakan tombol Nonaktifkan."
        );
      }
      if (err.code === "P2025") {
        return fail("Akun sudah tidak ditemukan.");
      }
    }
    return fail("Gagal menghapus akun. Silakan coba lagi.");
  }

  revalidatePath("/admin/users");
  return ok({ id: target.id });
}

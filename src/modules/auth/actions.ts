"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import {
  createUserSession,
  getClientIpAddress,
  hashPassword,
  hashToken,
  isLoginRateLimited,
  recordLoginAttempt,
  revokeCurrentSession,
  setActiveRoleCookie,
  verifyPassword,
} from "@/lib/auth";
import { getCurrentUser } from "@/lib/rbac";
import { recordAuditLog } from "@/modules/audit-log";
import {
  changePasswordSchema,
  loginSchema,
  setupPasswordWithTokenSchema,
  switchRoleSchema,
} from "./schema";

export async function loginAction(
  input: unknown
): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fieldErrors[key] = issue.message;
    }
    return fail("Periksa kembali email dan kata sandi Anda.", fieldErrors);
  }

  const email = parsed.data.email.toLowerCase();
  const ipAddress = await getClientIpAddress();

  // const limited = await isLoginRateLimited(email, ipAddress);
  // if (limited) {
  //   return fail(
  //     "Terlalu banyak percobaan masuk yang gagal. Tunggu 15 menit lalu coba lagi."
  //   );
  // }

  const user = await db.user.findUnique({
    where: { email },
    include: {
      orgUnits: { select: { orgUnitId: true } },
      competencies: { select: { standardId: true } },
      auditorAssignments: { select: { assessmentId: true } },
    },
  });

  if (!user || !user.isActive) {
    await recordLoginAttempt(email, ipAddress, false);
    return fail("Email atau kata sandi tidak cocok.");
  }

  const passwordValid = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!passwordValid) {
    await recordLoginAttempt(email, ipAddress, false);
    return fail("Email atau kata sandi tidak cocok.");
  }

  await recordLoginAttempt(email, ipAddress, true);
  await createUserSession(user.id);

  await db.$transaction(async (tx) => {
    await recordAuditLog(tx, {
      actorId: user.id,
      actorEmail: user.email,
      action: "AUTH_LOGIN",
      entityType: "User",
      entityId: user.id,
      summary: `Masuk ke sistem oleh ${user.email}`,
    });
  });

  return ok({ redirectTo: "/dashboard" });
}

export async function logoutAction(): Promise<void> {
  const currentUser = await getCurrentUser();
  if (currentUser) {
    await db.$transaction(async (tx) => {
      await recordAuditLog(tx, {
        actorId: currentUser.id,
        actorEmail: currentUser.email,
        action: "AUTH_LOGOUT",
        entityType: "User",
        entityId: currentUser.id,
        summary: `Keluar dari sistem oleh ${currentUser.email}`,
      });
    });
  }
  await revokeCurrentSession();
  redirect("/login");
}

export async function switchActiveRoleAction(
  input: unknown
): Promise<ActionResult<{ role: string }>> {
  const user = await getCurrentUser();
  if (!user) {
    return fail("Sesi Anda sudah berakhir. Silakan masuk kembali.");
  }

  const parsed = switchRoleSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Peran yang dipilih tidak valid.");
  }

  if (!user.availableRoles.includes(parsed.data.role)) {
    return fail("Akun Anda tidak memiliki akses ke peran tersebut.");
  }

  await setActiveRoleCookie(parsed.data.role);
  revalidatePath("/", "layout");
  return ok({ role: parsed.data.role });
}

export async function changePasswordAction(
  input: unknown
): Promise<ActionResult<{ updated: boolean }>> {
  const user = await getCurrentUser();
  if (!user) {
    return fail("Sesi Anda sudah berakhir. Silakan masuk kembali.");
  }

  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[String(issue.path[0] ?? "form")] = issue.message;
    }
    return fail("Periksa kembali isian kata sandi.", fieldErrors);
  }

  const dbUser = await db.user.findUnique({ where: { id: user.id } });
  if (!dbUser) {
    return fail("Akun tidak ditemukan.");
  }

  const valid = await verifyPassword(parsed.data.currentPassword, dbUser.passwordHash);
  if (!valid) {
    return fail("Kata sandi saat ini tidak cocok.", {
      currentPassword: "Kata sandi saat ini salah.",
    });
  }

  const newHash = await hashPassword(parsed.data.newPassword);
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        mustChangePassword: false,
      },
    });
    await recordAuditLog(tx, {
      actorId: user.id,
      actorEmail: user.email,
      action: "USER_PASSWORD_CHANGED",
      entityType: "User",
      entityId: user.id,
      summary: `Kata sandi diperbarui oleh ${user.email}`,
    });
  });

  revalidatePath("/", "layout");
  return ok({ updated: true });
}

export async function setupPasswordWithTokenAction(
  input: unknown
): Promise<ActionResult<{ updated: boolean }>> {
  const parsed = setupPasswordWithTokenSchema.safeParse(input);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      fieldErrors[String(issue.path[0] ?? "form")] = issue.message;
    }
    return fail("Periksa kembali isian kata sandi.", fieldErrors);
  }

  const tokenHash = hashToken(parsed.data.token);
  const tokenRow = await db.passwordSetupToken.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (
    !tokenRow ||
    tokenRow.usedAt !== null ||
    tokenRow.expiresAt <= new Date() ||
    !tokenRow.user.isActive
  ) {
    return fail(
      "Tautan pengaturan kata sandi tidak valid atau sudah kedaluwarsa. Minta Admin menerbitkan tautan baru."
    );
  }

  const newHash = await hashPassword(parsed.data.newPassword);
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: tokenRow.userId },
      data: {
        passwordHash: newHash,
        mustChangePassword: false,
      },
    });
    await tx.passwordSetupToken.update({
      where: { id: tokenRow.id },
      data: { usedAt: new Date() },
    });
    await tx.userSession.deleteMany({
      where: { userId: tokenRow.userId },
    });
    await recordAuditLog(tx, {
      actorId: tokenRow.userId,
      actorEmail: tokenRow.user.email,
      action: "USER_PASSWORD_SETUP",
      entityType: "User",
      entityId: tokenRow.userId,
      summary: `Kata sandi diatur ulang melalui tautan undangan untuk ${tokenRow.user.email}`,
    });
  });

  return ok({ updated: true });
}

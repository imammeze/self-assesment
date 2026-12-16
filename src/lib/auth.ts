import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";
import type { ActiveRoleKey } from "@/lib/labels";

export const SESSION_COOKIE_NAME = "sa_session";
export const ACTIVE_ROLE_COOKIE_NAME = "sa_role";
const SESSION_DURATION_MS = 1000 * 60 * 60 * 12; // 12 jam kerja
const LOGIN_WINDOW_MS = 1000 * 60 * 15; // 15 menit
const MAX_FAILED_ATTEMPTS = 5;

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function generateSecureToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export async function getClientIpAddress(): Promise<string> {
  const headerList = await headers();
  const forwarded = headerList.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0]?.trim() || "unknown";
  }
  return headerList.get("x-real-ip") ?? "local";
}

export async function isLoginRateLimited(email: string, ipAddress: string): Promise<boolean> {
  const since = new Date(Date.now() - LOGIN_WINDOW_MS);
  const [emailFailures, ipFailures] = await Promise.all([
    db.loginAttempt.count({
      where: {
        email: email.toLowerCase(),
        succeeded: false,
        createdAt: { gte: since },
      },
    }),
    db.loginAttempt.count({
      where: {
        ipAddress,
        succeeded: false,
        createdAt: { gte: since },
      },
    }),
  ]);

  return emailFailures >= MAX_FAILED_ATTEMPTS || ipFailures >= MAX_FAILED_ATTEMPTS * 3;
}

export async function recordLoginAttempt(
  email: string,
  ipAddress: string,
  succeeded: boolean
): Promise<void> {
  await db.loginAttempt.create({
    data: {
      email: email.toLowerCase(),
      ipAddress,
      succeeded,
    },
  });
}

export async function createUserSession(userId: string): Promise<string> {
  const rawToken = generateSecureToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  await db.userSession.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
    },
  });

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });

  return rawToken;
}

export async function revokeCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (rawToken) {
    const tokenHash = hashToken(rawToken);
    await db.userSession.deleteMany({
      where: { tokenHash },
    });
  }

  cookieStore.delete(SESSION_COOKIE_NAME);
  cookieStore.delete(ACTIVE_ROLE_COOKIE_NAME);
}

export async function setActiveRoleCookie(role: ActiveRoleKey): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_ROLE_COOKIE_NAME, role, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function getActiveRoleCookie(): Promise<ActiveRoleKey | null> {
  const cookieStore = await cookies();
  const value = cookieStore.get(ACTIVE_ROLE_COOKIE_NAME)?.value;
  if (value === "ADMIN" || value === "AUDITOR" || value === "AUDITEE") {
    return value;
  }
  return null;
}

export async function getSessionTokenFromCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
}

import { cache } from "react";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import {
  getActiveRoleCookie,
  getSessionTokenFromCookie,
  hashToken,
} from "@/lib/auth";
import type { ActiveRoleKey, AssessmentStatusKey, PeriodStatusKey } from "@/lib/labels";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  isAdmin: boolean;
  mustChangePassword: boolean;
  orgUnitIds: string[];
  blockedAuditUnitIds: string[];
  competencyStandardIds: string[];
  assignedAssessmentIds: string[];
  availableRoles: ActiveRoleKey[];
  activeRole: ActiveRoleKey;
}

export interface AssessmentAccessTarget {
  id: string;
  orgUnitId: string;
  status: AssessmentStatusKey;
  periodStatus: PeriodStatusKey;
  auditorUserIds: string[];
}

export interface AssessmentAccessDecision {
  canView: boolean;
  canDownloadEvidence: boolean;
  canAnswer: boolean;
  canSubmit: boolean;
  canReview: boolean;
  canSeeOptionScores: boolean;
  canSeeResultSummary: boolean;
  canManageFindingsAsAuditor: boolean;
  canUpdateMitigationAsAuditee: boolean;
}

// Mengembangkan daftar unit auditee ke seluruh unit anak di bawahnya (Divisi -> Departemen)
// agar Auditee Divisi juga diblokir mengaudit Departemen di bawah Divisi tersebut.
export function expandDescendantUnitIds(
  directUnitIds: readonly string[],
  allUnits: readonly { id: string; parentId: string | null }[]
): string[] {
  if (directUnitIds.length === 0) return [];

  const childrenByParent = new Map<string, string[]>();
  for (const unit of allUnits) {
    if (unit.parentId) {
      const list = childrenByParent.get(unit.parentId) ?? [];
      list.push(unit.id);
      childrenByParent.set(unit.parentId, list);
    }
  }

  const visited = new Set<string>(directUnitIds);
  const queue = [...directUnitIds];

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) continue;
    const children = childrenByParent.get(current) ?? [];
    for (const childId of children) {
      if (!visited.has(childId)) {
        visited.add(childId);
        queue.push(childId);
      }
    }
  }

  return Array.from(visited);
}

export function deriveAvailableRoles(input: {
  isAdmin: boolean;
  orgUnitIds: string[];
  competencyStandardIds: string[];
  assignedAssessmentIds: string[];
}): ActiveRoleKey[] {
  const roles: ActiveRoleKey[] = [];
  if (input.isAdmin) {
    roles.push("ADMIN");
  }
  if (input.competencyStandardIds.length > 0 || input.assignedAssessmentIds.length > 0) {
    roles.push("AUDITOR");
  }
  if (input.orgUnitIds.length > 0) {
    roles.push("AUDITEE");
  }
  return roles;
}

export function resolveActiveRole(
  availableRoles: ActiveRoleKey[],
  preferred: ActiveRoleKey | null
): ActiveRoleKey {
  if (preferred && availableRoles.includes(preferred)) {
    return preferred;
  }
  return availableRoles[0] ?? "AUDITEE";
}

// PRD 3.1 & K9: Auditor tidak boleh menilai unit kerja (maupun unit turunannya) tempat ia menjadi auditee.
export function canUserBeAuditorForUnit(
  blockedAuditUnitIds: readonly string[],
  targetOrgUnitId: string
): boolean {
  return !blockedAuditUnitIds.includes(targetOrgUnitId);
}

// Evaluasi hak akses murni terhadap sebuah assessment (digunakan di server action, route handler, dan pengujian unit).
export function evaluateAssessmentAccess(
  user: Pick<SessionUser, "id" | "isAdmin" | "orgUnitIds" | "blockedAuditUnitIds"> &
    Partial<
      Pick<
        SessionUser,
        "activeRole" | "competencyStandardIds" | "assignedAssessmentIds"
      >
    >,
  target: AssessmentAccessTarget
): AssessmentAccessDecision {
  const isAuditeeOfUnit = user.orgUnitIds.includes(target.orgUnitId);
  const isBlockedSelfAudit = user.blockedAuditUnitIds.includes(target.orgUnitId);
  const isAssignedAuditor = target.auditorUserIds.includes(user.id);

  // PRD K9: Meskipun terjadi salah penugasan historis, auditee unit atau unit induknya tetap diblokir meninjau.
  const canActAsAuditor = isAssignedAuditor && !isBlockedSelfAudit;

  // Auditor yang tidak ditugaskan tetap dapat melihat hasil unit lain (semua status) secara read-only,
  // namun tanpa hak validasi maupun mengunduh berkas evidence unit tersebut.
  const isAuditorObserverCandidate =
    !user.isAdmin &&
    user.activeRole === "AUDITOR" &&
    ((user.competencyStandardIds?.length ?? 0) > 0 ||
      (user.assignedAssessmentIds?.length ?? 0) > 0);
  const isExternalAuditorViewer =
    isAuditorObserverCandidate &&
    !canActAsAuditor &&
    !isAuditeeOfUnit &&
    !isBlockedSelfAudit;

  const canView =
    user.isAdmin || isAuditeeOfUnit || canActAsAuditor || isExternalAuditorViewer;
  const canDownloadEvidence = user.isAdmin || isAuditeeOfUnit || canActAsAuditor;

  const periodIsOpen = target.periodStatus === "OPEN";
  const auditeeEditableStatus =
    target.status === "DRAFT" || target.status === "NEEDS_REVISION";
  const auditorReviewableStatus =
    target.status === "SUBMITTED" || target.status === "IN_REVIEW";

  // PRD 3.1: Admin tidak mengubah jawaban atau nilai assessment; Auditor tidak menjawab.
  const canAnswer =
    isAuditeeOfUnit && !isAssignedAuditor && periodIsOpen && auditeeEditableStatus;
  const canSubmit = canAnswer;
  const canReview = canActAsAuditor && periodIsOpen && auditorReviewableStatus;

  // PRD K8: Nilai angka opsi disembunyikan dari Auditee, terlihat oleh Admin dan Auditor (non-auditee unit).
  // Ringkasan hasil (% Compliance per kategori, grafik radar, dan Finding Score) baru tampil untuk Auditee setelah dikirim/selesai.
  const canSeeOptionScores =
    user.isAdmin || canActAsAuditor || isExternalAuditorViewer;
  const canSeeResultSummary =
    user.isAdmin ||
    canActAsAuditor ||
    isExternalAuditorViewer ||
    (isAuditeeOfUnit &&
      (target.status === "SUBMITTED" ||
        target.status === "IN_REVIEW" ||
        target.status === "COMPLETED"));

  const canManageFindingsAsAuditor = canActAsAuditor && target.periodStatus !== "DRAFT";
  const canUpdateMitigationAsAuditee = isAuditeeOfUnit && !isAssignedAuditor;

  return {
    canView,
    canDownloadEvidence,
    canAnswer,
    canSubmit,
    canReview,
    canSeeOptionScores,
    canSeeResultSummary,
    canManageFindingsAsAuditor,
    canUpdateMitigationAsAuditee,
  };
}

const withRequestCache =
  typeof cache === "function"
    ? cache
    : <T extends (...args: never[]) => unknown>(fn: T): T => fn;

export const getCurrentUser = withRequestCache(
  async (): Promise<SessionUser | null> => {
    const rawToken = await getSessionTokenFromCookie();
    if (!rawToken) {
      return null;
    }

    const tokenHash = hashToken(rawToken);
    const session = await db.userSession.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            orgUnits: { select: { orgUnitId: true } },
            competencies: { select: { standardId: true } },
            auditorAssignments: { select: { assessmentId: true } },
          },
        },
      },
    });

    if (!session || session.expiresAt <= new Date() || !session.user.isActive) {
      return null;
    }

    const orgUnitIds = session.user.orgUnits.map((u) => u.orgUnitId);
    const blockedAuditUnitIds =
      orgUnitIds.length > 0
        ? expandDescendantUnitIds(
            orgUnitIds,
            await db.orgUnit.findMany({ select: { id: true, parentId: true } })
          )
        : [];

    const competencyStandardIds = session.user.competencies.map(
      (c) => c.standardId
    );
    const assignedAssessmentIds = session.user.auditorAssignments.map(
      (a) => a.assessmentId
    );

    const availableRoles = deriveAvailableRoles({
      isAdmin: session.user.isAdmin,
      orgUnitIds,
      competencyStandardIds,
      assignedAssessmentIds,
    });

    const preferredRole = await getActiveRoleCookie();
    const activeRole = resolveActiveRole(availableRoles, preferredRole);

    return {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      isAdmin: session.user.isAdmin,
      mustChangePassword: session.user.mustChangePassword,
      orgUnitIds,
      blockedAuditUnitIds,
      competencyStandardIds,
      assignedAssessmentIds,
      availableRoles,
      activeRole,
    };
  }
);

export function canAccessMonitoringDashboard(
  user: Pick<
    SessionUser,
    "isAdmin" | "activeRole" | "competencyStandardIds" | "assignedAssessmentIds"
  >
): boolean {
  if (user.isAdmin) return true;
  return (
    user.activeRole === "AUDITOR" &&
    (user.competencyStandardIds.length > 0 ||
      user.assignedAssessmentIds.length > 0)
  );
}

export async function requireAuth(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireAuth();
  if (!user.isAdmin) {
    redirect("/dashboard");
  }
  return user;
}

export async function requireAuditorOrAdmin(): Promise<SessionUser> {
  const user = await requireAuth();
  if (!canAccessMonitoringDashboard(user)) {
    redirect("/dashboard");
  }
  return user;
}

export async function requireAdminApi(): Promise<SessionUser | null> {
  const user = await getCurrentUser();
  if (!user || !user.isAdmin) {
    return null;
  }
  return user;
}

export async function requireMonitoringApi(): Promise<SessionUser | null> {
  const user = await getCurrentUser();
  if (!user || !canAccessMonitoringDashboard(user)) {
    return null;
  }
  return user;
}

export async function getAssessmentAccessForUser(
  user: SessionUser,
  assessmentId: string
): Promise<{
  assessment: AssessmentAccessTarget;
  access: AssessmentAccessDecision;
} | null> {
  const row = await db.assessment.findUnique({
    where: { id: assessmentId },
    select: {
      id: true,
      orgUnitId: true,
      status: true,
      period: { select: { status: true } },
      auditors: { select: { userId: true } },
    },
  });

  if (!row) {
    return null;
  }

  const target: AssessmentAccessTarget = {
    id: row.id,
    orgUnitId: row.orgUnitId,
    status: row.status,
    periodStatus: row.period.status,
    auditorUserIds: row.auditors.map((a) => a.userId),
  };

  return {
    assessment: target,
    access: evaluateAssessmentAccess(user, target),
  };
}

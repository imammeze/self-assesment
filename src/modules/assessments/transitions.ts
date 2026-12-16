import type { AssessmentStatusKey } from "@/lib/labels";

export type TransitionActorRole = "AUDITEE" | "AUDITOR";

const ALLOWED_TRANSITIONS: Record<
  AssessmentStatusKey,
  Array<{ to: AssessmentStatusKey; by: TransitionActorRole }>
> = {
  DRAFT: [{ to: "SUBMITTED", by: "AUDITEE" }],
  SUBMITTED: [
    { to: "IN_REVIEW", by: "AUDITOR" },
    { to: "NEEDS_REVISION", by: "AUDITOR" },
    { to: "COMPLETED", by: "AUDITOR" },
  ],
  IN_REVIEW: [
    { to: "NEEDS_REVISION", by: "AUDITOR" },
    { to: "COMPLETED", by: "AUDITOR" },
  ],
  NEEDS_REVISION: [{ to: "SUBMITTED", by: "AUDITEE" }],
  COMPLETED: [],
};

// AGENTS.md 5.4: Perpindahan status assessment wajib lewat satu fungsi transisi terpusat.
export function canTransitionAssessmentStatus(
  from: AssessmentStatusKey,
  to: AssessmentStatusKey,
  by: TransitionActorRole
): boolean {
  const candidates = ALLOWED_TRANSITIONS[from] ?? [];
  return candidates.some((rule) => rule.to === to && rule.by === by);
}

export function assertAssessmentTransition(
  from: AssessmentStatusKey,
  to: AssessmentStatusKey,
  by: TransitionActorRole
): void {
  if (!canTransitionAssessmentStatus(from, to, by)) {
    throw new Error(
      `Perpindahan status assessment dari ${from} ke ${to} tidak diizinkan untuk peran ${by}.`
    );
  }
}

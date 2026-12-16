import type { FindingFollowUpStatusKey } from "@/lib/labels";

export type FindingActorRole = "AUDITEE" | "AUDITOR";

const ALLOWED_FINDING_TRANSITIONS: Record<
  FindingFollowUpStatusKey,
  Array<{ to: FindingFollowUpStatusKey; by: FindingActorRole }>
> = {
  OPEN: [
    { to: "IN_PROGRESS", by: "AUDITEE" },
    { to: "WAITING_VERIFICATION", by: "AUDITEE" },
  ],
  IN_PROGRESS: [
    { to: "IN_PROGRESS", by: "AUDITEE" },
    { to: "WAITING_VERIFICATION", by: "AUDITEE" },
  ],
  WAITING_VERIFICATION: [
    { to: "CLOSED", by: "AUDITOR" },
    { to: "IN_PROGRESS", by: "AUDITOR" },
  ],
  CLOSED: [],
};

// AGENTS.md 5.4: Perpindahan status tindak lanjut temuan wajib melalui satu fungsi transisi terpusat.
export function canTransitionFindingStatus(
  from: FindingFollowUpStatusKey,
  to: FindingFollowUpStatusKey,
  by: FindingActorRole
): boolean {
  const candidates = ALLOWED_FINDING_TRANSITIONS[from] ?? [];
  return candidates.some((rule) => rule.to === to && rule.by === by);
}

export function assertFindingTransition(
  from: FindingFollowUpStatusKey,
  to: FindingFollowUpStatusKey,
  by: FindingActorRole
): void {
  if (!canTransitionFindingStatus(from, to, by)) {
    throw new Error(
      `Perpindahan status temuan dari ${from} ke ${to} tidak diizinkan untuk peran ${by}.`
    );
  }
}

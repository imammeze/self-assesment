export type AssessmentStatusKey =
  | "DRAFT"
  | "SUBMITTED"
  | "IN_REVIEW"
  | "NEEDS_REVISION"
  | "COMPLETED";

export type PeriodStatusKey = "DRAFT" | "OPEN" | "CLOSED";

export type FindingStatusKey =
  | "COMPLIANCE"
  | "OFI"
  | "MINOR_NC"
  | "MAJOR_NC"
  | "NOT_COMPLIANCE";

export type FindingFollowUpStatusKey =
  | "OPEN"
  | "IN_PROGRESS"
  | "WAITING_VERIFICATION"
  | "CLOSED";

export type ReviewDecisionKey = "APPROVED" | "SCORE_CHANGED" | "REVISION_REQUESTED";

export type ActiveRoleKey = "ADMIN" | "AUDITOR" | "AUDITEE";

export type OrgUnitTypeKey = "DIRECTORATE" | "DIVISION" | "DEPARTMENT";

export const APP_NAME = "Self Assesment";

export const ORG_UNIT_TYPE_LABELS: Record<OrgUnitTypeKey, string> = {
  DIRECTORATE: "Direktorat",
  DIVISION: "Divisi",
  DEPARTMENT: "Departemen",
};

export const ROLE_LABELS: Record<ActiveRoleKey, string> = {
  ADMIN: "Admin",
  AUDITOR: "Auditor",
  AUDITEE: "Auditee",
};

export const PERIOD_STATUS_LABELS: Record<PeriodStatusKey, string> = {
  DRAFT: "Draf",
  OPEN: "Dibuka",
  CLOSED: "Ditutup",
};

export const ASSESSMENT_STATUS_LABELS: Record<AssessmentStatusKey, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Dikirim",
  IN_REVIEW: "Dalam Review",
  NEEDS_REVISION: "Perlu Revisi",
  COMPLETED: "Selesai",
};

export const FINDING_STATUS_LABELS: Record<FindingStatusKey, string> = {
  COMPLIANCE: "Compliance",
  OFI: "OFI",
  MINOR_NC: "Minor N/C",
  MAJOR_NC: "Major N/C",
  NOT_COMPLIANCE: "Not Compliance",
};

// PRD 7.2 & K3: Legenda poin bawaan 5/4/3/2/1 tanpa angka 0.
export const DEFAULT_FINDING_POINTS: Record<FindingStatusKey, number> = {
  COMPLIANCE: 5,
  OFI: 4,
  MINOR_NC: 3,
  MAJOR_NC: 2,
  NOT_COMPLIANCE: 1,
};

export const FINDING_FOLLOW_UP_LABELS: Record<FindingFollowUpStatusKey, string> = {
  OPEN: "Terbuka",
  IN_PROGRESS: "Dalam Perbaikan",
  WAITING_VERIFICATION: "Menunggu Verifikasi",
  CLOSED: "Ditutup",
};

export const REVIEW_DECISION_LABELS: Record<ReviewDecisionKey, string> = {
  APPROVED: "Setuju",
  SCORE_CHANGED: "Ubah nilai",
  REVISION_REQUESTED: "Minta revisi",
};

export const SCORE_SOURCE_LABELS = {
  VALIDATED: "Nilai tervalidasi auditor",
  SELF: "Nilai self auditee",
  MIXED: "Campuran nilai tervalidasi dan nilai self",
} as const;

export const FINDING_SOURCE_LABELS = {
  VALIDATED: "Tervalidasi auditor",
  SELF: "Usulan awal auditee (belum divalidasi)",
  MIXED: "Campuran usulan awal auditee dan validasi auditor",
} as const;

// Pemetaan kode kompetensi auditor dari Excel lama (PRD K11).
export const EXCEL_AUDITOR_ISO_CODE_MAP: Record<string, string> = {
  "91": "ISO-9001",
  "91K": "ISO-9001",
  "9001": "ISO-9001",
  "27K": "ISO-27001",
  "27001": "ISO-27001",
  "14K": "ISO-14001",
  "14001": "ISO-14001",
  "45K": "ISO-45001",
  "45001": "ISO-45001",
  "37K": "ISO-37001",
  "37001": "ISO-37001",
};

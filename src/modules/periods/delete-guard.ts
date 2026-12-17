import type { AssessmentStatusKey, PeriodStatusKey } from "@/lib/labels";

export interface AssessmentUsageSnapshot {
  status: AssessmentStatusKey;
  answersCount: number;
  evidencesCount: number;
  findingsCount: number;
}

export interface PeriodDeletionImpact {
  assessmentsCount: number;
  answersCount: number;
  evidencesCount: number;
  findingsCount: number;
}

// Tahap development: Admin diizinkan menghapus sesi dan periode beserta seluruh data di dalamnya.
export function getAssessmentDeleteBlockReason(
  asm: AssessmentUsageSnapshot
): string | null {
  void asm;
  return null;
}

export function getPeriodDeleteBlockReason(input: {
  status: PeriodStatusKey;
  assessments: readonly AssessmentUsageSnapshot[];
}): string | null {
  void input;
  return null;
}

export function summarizePeriodDeletionImpact(
  assessments: readonly AssessmentUsageSnapshot[]
): PeriodDeletionImpact {
  let answersCount = 0;
  let evidencesCount = 0;
  let findingsCount = 0;

  for (const asm of assessments) {
    answersCount += asm.answersCount;
    evidencesCount += asm.evidencesCount;
    findingsCount += asm.findingsCount;
  }

  return {
    assessmentsCount: assessments.length,
    answersCount,
    evidencesCount,
    findingsCount,
  };
}

export function getAssessmentDeleteWarning(
  asm: AssessmentUsageSnapshot
): string | null {
  const hasActivity =
    asm.answersCount > 0 ||
    asm.evidencesCount > 0 ||
    asm.findingsCount > 0 ||
    asm.status !== "DRAFT";
  if (!hasActivity) return null;

  return `Perhatian: Sesi ini sudah memiliki ${asm.answersCount} jawaban, ${asm.evidencesCount} evidence, dan ${asm.findingsCount} temuan yang akan ikut terhapus permanen.`;
}

export function getPeriodDeleteWarning(input: {
  status: PeriodStatusKey;
  assessments: readonly AssessmentUsageSnapshot[];
}): string | null {
  const impact = summarizePeriodDeletionImpact(input.assessments);
  const hasActivity =
    impact.assessmentsCount > 0 ||
    impact.answersCount > 0 ||
    impact.evidencesCount > 0 ||
    impact.findingsCount > 0 ||
    input.status !== "DRAFT";
  if (!hasActivity) return null;

  return `Perhatian: Periode ini memuat ${impact.assessmentsCount} sesi assessment, ${impact.answersCount} jawaban, ${impact.evidencesCount} evidence, dan ${impact.findingsCount} temuan yang akan ikut terhapus permanen.`;
}

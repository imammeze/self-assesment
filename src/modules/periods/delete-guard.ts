import type { AssessmentStatusKey, PeriodStatusKey } from "@/lib/labels";

export interface AssessmentUsageSnapshot {
  status: AssessmentStatusKey;
  answersCount: number;
  evidencesCount: number;
  findingsCount: number;
}

export function getAssessmentDeleteBlockReason(
  asm: AssessmentUsageSnapshot
): string | null {
  if (asm.answersCount > 0 || asm.evidencesCount > 0 || asm.findingsCount > 0) {
    return "Assessment tidak dapat dihapus karena sudah memiliki jawaban, evidence, atau temuan. Gunakan Tutup periode bila audit sudah selesai.";
  }
  if (asm.status !== "DRAFT") {
    return "Assessment yang sudah dikirim atau ditinjau tidak dapat dihapus.";
  }
  return null;
}

export function getPeriodDeleteBlockReason(input: {
  status: PeriodStatusKey;
  assessments: readonly AssessmentUsageSnapshot[];
}): string | null {
  if (input.status === "DRAFT" && input.assessments.length === 0) {
    return null;
  }

  for (const asm of input.assessments) {
    if (
      asm.answersCount > 0 ||
      asm.evidencesCount > 0 ||
      asm.findingsCount > 0 ||
      asm.status !== "DRAFT"
    ) {
      return "Periode tidak dapat dihapus karena sudah ada assessment yang memiliki jawaban, evidence, temuan, atau sudah dikirim. Gunakan Tutup periode sebagai gantinya.";
    }
  }

  return null;
}

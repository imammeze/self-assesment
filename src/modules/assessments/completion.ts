import type { FindingStatusKey } from "@/lib/labels";

export interface AuditeeCompletionInput {
  isNa: boolean;
  naReason: string | null;
  allowNa: boolean;
  selfOptionId: string | null;
  selfFindingStatusCode: FindingStatusKey | null;
  selfMitigationPlan?: string | null;
  selfNcaDate?: string | Date | null;
  selfDueDate?: string | Date | null;
  activeEvidenceCount: number;
}

export interface AuditeeCompletionResult {
  complete: boolean;
  label: string;
  hasChoiceOrNa: boolean;
  missingParts: string[];
}

export function requiresSelfMitigationPlan(
  code: FindingStatusKey | string | null | undefined
): boolean {
  return (
    code === "MINOR_NC" ||
    code === "MAJOR_NC" ||
    code === "NOT_COMPLIANCE"
  );
}

export function evaluateAuditeeQuestionCompletion(
  input: AuditeeCompletionInput
): AuditeeCompletionResult {
  if (input.isNa) {
    const validNa = Boolean(
      input.allowNa && input.naReason && input.naReason.trim().length >= 5
    );
    return validNa
      ? {
          complete: true,
          label: "N/A diajukan",
          hasChoiceOrNa: true,
          missingParts: [],
        }
      : {
          complete: false,
          label: "Alasan N/A kurang",
          hasChoiceOrNa: false,
          missingParts: ["alasan N/A"],
        };
  }

  const hasOption = Boolean(input.selfOptionId);
  const hasFindingStatus = Boolean(input.selfFindingStatusCode);
  const hasEvidence = input.activeEvidenceCount > 0;
  const requiresNcaPlan = requiresSelfMitigationPlan(
    input.selfFindingStatusCode
  );
  const hasMinorMitigation =
    !requiresNcaPlan ||
    Boolean(input.selfMitigationPlan && input.selfMitigationPlan.trim().length > 0);
  const hasMinorNcaDate = !requiresNcaPlan || Boolean(input.selfNcaDate);
  const hasMinorDueDate = !requiresNcaPlan || Boolean(input.selfDueDate);

  const missingParts: string[] = [];
  if (!hasOption) missingParts.push("jawaban");
  if (!hasFindingStatus) missingParts.push("status temuan");
  if (!hasMinorMitigation) missingParts.push("Mitigation Plan");
  if (!hasMinorNcaDate) missingParts.push("Date NCA");
  if (!hasMinorDueDate) missingParts.push("Due Date");
  if (!hasEvidence) missingParts.push("evidence");

  if (missingParts.length === 0) {
    return {
      complete: true,
      label: "Lengkap",
      hasChoiceOrNa: true,
      missingParts: [],
    };
  }

  let label = "Belum dijawab";
  if (hasOption && !hasFindingStatus && !hasEvidence) {
    label = "Status & evidence kurang";
  } else if (hasOption && !hasFindingStatus) {
    label = "Status temuan belum dipilih";
  } else if (hasOption && hasFindingStatus && !hasEvidence) {
    label = "Evidence kurang";
  } else if (
    hasOption &&
    requiresNcaPlan &&
    (!hasMinorMitigation || !hasMinorNcaDate || !hasMinorDueDate)
  ) {
    label = "Data tindak lanjut kurang";
  } else if (!hasOption && (hasFindingStatus || hasEvidence)) {
    label = "Jawaban belum dipilih";
  }

  return {
    complete: false,
    label,
    hasChoiceOrNa: hasOption,
    missingParts,
  };
}

export function getAuditeeActionLabel(input: {
  status: string;
  periodStatus: string;
  totalQuestions: number;
  totalAnswered: number;
  totalWithEvidence: number;
}): string {
  const isEditable =
    input.periodStatus === "OPEN" &&
    (input.status === "DRAFT" || input.status === "NEEDS_REVISION");
  if (!isEditable) {
    return "Buka lembar kerja assessment";
  }
  if (input.status === "NEEDS_REVISION") {
    return "Lanjutkan pengisian";
  }
  if (
    input.totalQuestions > 0 &&
    input.totalWithEvidence === input.totalQuestions
  ) {
    return "Buka lembar kerja assessment";
  }
  if (input.totalAnswered === 0) {
    return "Mulai pengisian";
  }
  return "Lanjutkan pengisian";
}

export function getAuditeeContinueHref(input: {
  id: string;
  status: string;
  periodStatus: string;
  firstIncompleteQuestionId: string | null;
}): string {
  const canContinueEditing =
    input.periodStatus === "OPEN" &&
    (input.status === "DRAFT" || input.status === "NEEDS_REVISION");
  if (canContinueEditing && input.firstIncompleteQuestionId) {
    return `/assessments/${input.id}#q-${input.firstIncompleteQuestionId}`;
  }
  return `/assessments/${input.id}`;
}

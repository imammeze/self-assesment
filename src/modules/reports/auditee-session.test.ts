import { describe, expect, it } from "vitest";
import { getAuditeeActionLabel, getAuditeeContinueHref } from "./auditee-session";

describe("auditee session action label & continue href", () => {
  it("menampilkan 'Buka lembar kerja assessment' saat periode ditutup meskipun status masih DRAFT", () => {
    expect(
      getAuditeeActionLabel({
        status: "DRAFT",
        periodStatus: "CLOSED",
        totalQuestions: 48,
        totalAnswered: 10,
        totalWithEvidence: 10,
      })
    ).toBe("Buka lembar kerja assessment");

    expect(
      getAuditeeContinueHref({
        id: "asm-1",
        status: "DRAFT",
        periodStatus: "CLOSED",
        firstIncompleteQuestionId: "q-11",
      })
    ).toBe("/assessments/asm-1");
  });

  it("menampilkan label dinamis saat periode masih dibuka", () => {
    expect(
      getAuditeeActionLabel({
        status: "DRAFT",
        periodStatus: "OPEN",
        totalQuestions: 10,
        totalAnswered: 0,
        totalWithEvidence: 0,
      })
    ).toBe("Mulai pengisian");

    expect(
      getAuditeeActionLabel({
        status: "DRAFT",
        periodStatus: "OPEN",
        totalQuestions: 10,
        totalAnswered: 3,
        totalWithEvidence: 2,
      })
    ).toBe("Lanjutkan pengisian");

    expect(
      getAuditeeContinueHref({
        id: "asm-1",
        status: "DRAFT",
        periodStatus: "OPEN",
        firstIncompleteQuestionId: "q-3",
      })
    ).toBe("/assessments/asm-1#q-q-3");
  });
});

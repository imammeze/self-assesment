import { describe, expect, it } from "vitest";
import { evaluateAuditeeQuestionCompletion } from "./completion";

describe("evaluateAuditeeQuestionCompletion", () => {
  it("menganggap lengkap hanya bila jawaban, status temuan awal, dan minimal 1 evidence aktif terisi", () => {
    expect(
      evaluateAuditeeQuestionCompletion({
        isNa: false,
        naReason: null,
        allowNa: false,
        selfOptionId: "opt-1",
        selfFindingStatusCode: "COMPLIANCE",
        activeEvidenceCount: 1,
      })
    ).toEqual({
      complete: true,
      label: "Lengkap",
      hasChoiceOrNa: true,
      missingParts: [],
    });

    const missingStatus = evaluateAuditeeQuestionCompletion({
      isNa: false,
      naReason: null,
      allowNa: false,
      selfOptionId: "opt-1",
      selfFindingStatusCode: null,
      activeEvidenceCount: 1,
    });
    expect(missingStatus.complete).toBe(false);
    expect(missingStatus.missingParts).toEqual(["status temuan"]);
    expect(missingStatus.label).toBe("Status temuan belum dipilih");

    const missingEvidenceAndStatus = evaluateAuditeeQuestionCompletion({
      isNa: false,
      naReason: null,
      allowNa: false,
      selfOptionId: "opt-1",
      selfFindingStatusCode: null,
      activeEvidenceCount: 0,
    });
    expect(missingEvidenceAndStatus.complete).toBe(false);
    expect(missingEvidenceAndStatus.missingParts).toEqual([
      "status temuan",
      "evidence",
    ]);
  });

  it("menganggap N/A beralasan valid lengkap tanpa status temuan atau evidence", () => {
    expect(
      evaluateAuditeeQuestionCompletion({
        isNa: true,
        naReason: "Proses ini tidak dilakukan oleh unit kerja kami.",
        allowNa: true,
        selfOptionId: null,
        selfFindingStatusCode: null,
        activeEvidenceCount: 0,
      })
    ).toEqual({
      complete: true,
      label: "N/A diajukan",
      hasChoiceOrNa: true,
      missingParts: [],
    });

    expect(
      evaluateAuditeeQuestionCompletion({
        isNa: true,
        naReason: "N/A",
        allowNa: true,
        selfOptionId: null,
        selfFindingStatusCode: null,
        activeEvidenceCount: 0,
      }).complete
    ).toBe(false);
  });
});

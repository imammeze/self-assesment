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

  it("mewajibkan Mitigation Plan, Date NCA, dan Due Date saat status temuan awal MINOR_NC, MAJOR_NC, atau NOT_COMPLIANCE", () => {
    for (const statusCode of ["MINOR_NC", "MAJOR_NC", "NOT_COMPLIANCE"] as const) {
      const incomplete = evaluateAuditeeQuestionCompletion({
        isNa: false,
        naReason: null,
        allowNa: false,
        selfOptionId: "opt-1",
        selfFindingStatusCode: statusCode,
        selfMitigationPlan: " ",
        selfNcaDate: null,
        selfDueDate: null,
        activeEvidenceCount: 1,
      });
      expect(incomplete.complete).toBe(false);
      expect(incomplete.label).toBe("Data tindak lanjut kurang");
      expect(incomplete.missingParts).toEqual([
        "Mitigation Plan",
        "Date NCA",
        "Due Date",
      ]);

      const complete = evaluateAuditeeQuestionCompletion({
        isNa: false,
        naReason: null,
        allowNa: false,
        selfOptionId: "opt-1",
        selfFindingStatusCode: statusCode,
        selfMitigationPlan: "Melengkapi SOP pengendalian dokumen",
        selfNcaDate: "2026-12-18",
        selfDueDate: "2026-12-31",
        activeEvidenceCount: 1,
      });
      expect(complete).toEqual({
        complete: true,
        label: "Lengkap",
        hasChoiceOrNa: true,
        missingParts: [],
      });
    }

    // Status COMPLIANCE dan OFI tidak mewajibkan form tindak lanjut NCA pada Auditee
    for (const okStatus of ["COMPLIANCE", "OFI"] as const) {
      expect(
        evaluateAuditeeQuestionCompletion({
          isNa: false,
          naReason: null,
          allowNa: false,
          selfOptionId: "opt-1",
          selfFindingStatusCode: okStatus,
          activeEvidenceCount: 1,
        }).complete
      ).toBe(true);
    }
  });
});

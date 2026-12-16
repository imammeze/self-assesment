import { describe, expect, it } from "vitest";
import {
  assertAssessmentTransition,
  canTransitionAssessmentStatus,
} from "./transitions";

describe("Assessment status transitions (AGENTS.md 5.4)", () => {
  it("mengizinkan Auditee mengirim dari DRAFT dan NEEDS_REVISION ke SUBMITTED", () => {
    expect(canTransitionAssessmentStatus("DRAFT", "SUBMITTED", "AUDITEE")).toBe(true);
    expect(
      canTransitionAssessmentStatus("NEEDS_REVISION", "SUBMITTED", "AUDITEE")
    ).toBe(true);
  });

  it("uji negatif: Auditee tidak boleh langsung menyelesaikan assessment atau menarik kembali SUBMITTED", () => {
    expect(canTransitionAssessmentStatus("DRAFT", "COMPLETED", "AUDITEE")).toBe(false);
    expect(canTransitionAssessmentStatus("SUBMITTED", "DRAFT", "AUDITEE")).toBe(false);
    expect(
      canTransitionAssessmentStatus("SUBMITTED", "COMPLETED", "AUDITEE")
    ).toBe(false);
  });

  it("mengizinkan Auditor memindahkan SUBMITTED/IN_REVIEW ke IN_REVIEW, NEEDS_REVISION, atau COMPLETED", () => {
    expect(canTransitionAssessmentStatus("SUBMITTED", "IN_REVIEW", "AUDITOR")).toBe(
      true
    );
    expect(
      canTransitionAssessmentStatus("IN_REVIEW", "NEEDS_REVISION", "AUDITOR")
    ).toBe(true);
    expect(canTransitionAssessmentStatus("IN_REVIEW", "COMPLETED", "AUDITOR")).toBe(
      true
    );
  });

  it("uji negatif: Auditor tidak boleh mengirim DRAFT atau mengubah assessment yang sudah COMPLETED", () => {
    expect(canTransitionAssessmentStatus("DRAFT", "SUBMITTED", "AUDITOR")).toBe(false);
    expect(canTransitionAssessmentStatus("DRAFT", "COMPLETED", "AUDITOR")).toBe(false);
    expect(
      canTransitionAssessmentStatus("COMPLETED", "IN_REVIEW", "AUDITOR")
    ).toBe(false);
    expect(() =>
      assertAssessmentTransition("COMPLETED", "NEEDS_REVISION", "AUDITOR")
    ).toThrow();
  });
});

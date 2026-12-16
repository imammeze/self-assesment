import { describe, expect, it } from "vitest";
import {
  assertFindingTransition,
  canTransitionFindingStatus,
} from "./transitions";

describe("Finding follow-up status transitions (PRD 6.6 & AGENTS.md 5.4)", () => {
  it("mengizinkan Auditee memperbarui status OPEN/IN_PROGRESS ke IN_PROGRESS atau WAITING_VERIFICATION", () => {
    expect(canTransitionFindingStatus("OPEN", "IN_PROGRESS", "AUDITEE")).toBe(true);
    expect(
      canTransitionFindingStatus("OPEN", "WAITING_VERIFICATION", "AUDITEE")
    ).toBe(true);
    expect(
      canTransitionFindingStatus("IN_PROGRESS", "WAITING_VERIFICATION", "AUDITEE")
    ).toBe(true);
  });

  it("uji negatif: Auditee tidak boleh menutup temuan sendiri tanpa verifikasi Auditor", () => {
    expect(canTransitionFindingStatus("OPEN", "CLOSED", "AUDITEE")).toBe(false);
    expect(canTransitionFindingStatus("IN_PROGRESS", "CLOSED", "AUDITEE")).toBe(
      false
    );
    expect(
      canTransitionFindingStatus("WAITING_VERIFICATION", "CLOSED", "AUDITEE")
    ).toBe(false);
  });

  it("mengizinkan Auditor menutup atau mengembalikan temuan dari WAITING_VERIFICATION", () => {
    expect(
      canTransitionFindingStatus("WAITING_VERIFICATION", "CLOSED", "AUDITOR")
    ).toBe(true);
    expect(
      canTransitionFindingStatus("WAITING_VERIFICATION", "IN_PROGRESS", "AUDITOR")
    ).toBe(true);
    expect(canTransitionFindingStatus("CLOSED", "OPEN", "AUDITOR")).toBe(false);
    expect(() =>
      assertFindingTransition("CLOSED", "IN_PROGRESS", "AUDITOR")
    ).toThrow();
  });
});

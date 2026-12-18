import { describe, expect, it } from "vitest";
import {
  DEFAULT_MAX_EVIDENCE_FILE_SIZE_MB,
  parseMaxEvidenceFileSizeMb,
} from "./settings";

describe("parseMaxEvidenceFileSizeMb", () => {
  it("menggunakan nilai pengaturan admin bila berada dalam rentang valid", () => {
    expect(parseMaxEvidenceFileSizeMb("15")).toBe(15);
    expect(parseMaxEvidenceFileSizeMb("100")).toBe(100);
    expect(parseMaxEvidenceFileSizeMb("1")).toBe(1);
  });

  it("menggunakan nilai bawaan saat nilai kosong atau di luar rentang", () => {
    expect(parseMaxEvidenceFileSizeMb(null)).toBe(
      DEFAULT_MAX_EVIDENCE_FILE_SIZE_MB
    );
    expect(parseMaxEvidenceFileSizeMb("")).toBe(
      DEFAULT_MAX_EVIDENCE_FILE_SIZE_MB
    );
    expect(parseMaxEvidenceFileSizeMb("0")).toBe(
      DEFAULT_MAX_EVIDENCE_FILE_SIZE_MB
    );
    expect(parseMaxEvidenceFileSizeMb("150")).toBe(
      DEFAULT_MAX_EVIDENCE_FILE_SIZE_MB
    );
    expect(parseMaxEvidenceFileSizeMb("abc")).toBe(
      DEFAULT_MAX_EVIDENCE_FILE_SIZE_MB
    );
  });
});

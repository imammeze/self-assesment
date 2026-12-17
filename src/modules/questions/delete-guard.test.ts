import { describe, expect, it } from "vitest";
import {
  detectStandardByFilename,
  getQuestionDeleteBlockReason,
  partitionQuestionsForDelete,
} from "./filter";

describe("question delete guards", () => {
  it("mengizinkan hapus pertanyaan tanpa snapshot dan menolak bila sudah dipakai pada assessment", () => {
    expect(getQuestionDeleteBlockReason(0)).toBeNull();
    expect(getQuestionDeleteBlockReason(2)).toMatch(/2 snapshot assessment/i);
  });

  it("memisahkan pertanyaan yang dapat dihapus dan yang harus dilewati saat hapus massal", () => {
    const result = partitionQuestionsForDelete([
      { id: "q1", snapshotsCount: 0 },
      { id: "q2", snapshotsCount: 3 },
      { id: "q3", snapshotsCount: 0 },
      { id: "q4", snapshotsCount: 1 },
    ]);

    expect(result).toEqual({
      deletableIds: ["q1", "q3"],
      usedIds: ["q2", "q4"],
    });
  });

  it("mendeteksi standar ISO dari nama berkas Excel dengan tepat", () => {
    const standards = [
      { id: "s1", code: "ISO-14001", name: "ISO 14001" },
      { id: "s2", code: "ISO-37001", name: "ISO 37001" },
      { id: "s3", code: "ISO-9001", name: "ISO 9001" },
    ];

    expect(
      detectStandardByFilename(
        "Master_Checklist_Self_Assessment_ISO_37001_2016_for_2026.xlsx",
        standards
      )?.id
    ).toBe("s2");

    expect(
      detectStandardByFilename("Pertanyaan_Umum.xlsx", standards)
    ).toBeNull();
  });
});

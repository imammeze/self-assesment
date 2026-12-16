import { describe, expect, it } from "vitest";
import {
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
});

import { describe, expect, it } from "vitest";
import {
  getCategoryDeleteBlockReason,
  getClauseDeleteBlockReason,
  getStandardDeleteBlockReason,
  partitionClausesForDelete,
} from "./delete-guard";

describe("standards, categories, and clauses delete guards (AGENTS.md 5.3)", () => {
  it("mengizinkan hapus standar kosong dan menolak bila masih memiliki relasi", () => {
    expect(
      getStandardDeleteBlockReason({
        categoriesCount: 0,
        clausesCount: 0,
        questionsCount: 0,
        assessmentsCount: 0,
        periodStandardsCount: 0,
      })
    ).toBeNull();

    const reason = getStandardDeleteBlockReason({
      categoriesCount: 3,
      clausesCount: 10,
      questionsCount: 0,
      assessmentsCount: 1,
      periodStandardsCount: 0,
    });
    expect(reason).toMatch(/3 kategori/);
    expect(reason).toMatch(/10 klausul/);
    expect(reason).toMatch(/1 assessment/);
  });

  it("mengizinkan hapus kategori kosong dan menolak bila masih memiliki klausul atau pertanyaan", () => {
    expect(
      getCategoryDeleteBlockReason({ clausesCount: 0, questionsCount: 0 })
    ).toBeNull();
    expect(
      getCategoryDeleteBlockReason({ clausesCount: 2, questionsCount: 4 })
    ).toMatch(/2 klausul dan 4 pertanyaan/);
  });

  it("mengizinkan hapus klausul tanpa anak dan pertanyaan, menolak bila sudah dipakai", () => {
    expect(
      getClauseDeleteBlockReason({ childrenCount: 0, questionsCount: 0 })
    ).toBeNull();
    expect(
      getClauseDeleteBlockReason({ childrenCount: 1, questionsCount: 0 })
    ).toMatch(/1 sub-klausul/);
    expect(
      getClauseDeleteBlockReason({ childrenCount: 0, questionsCount: 5 })
    ).toMatch(/5 pertanyaan/);
  });

  it("memisahkan klausul yang boleh dihapus dan yang dilewati saat hapus massal", () => {
    const result = partitionClausesForDelete([
      { id: "c1", childrenCount: 0, questionsCount: 0 },
      { id: "c2", childrenCount: 1, questionsCount: 0 },
      { id: "c3", childrenCount: 0, questionsCount: 3 },
      { id: "c4", childrenCount: 0, questionsCount: 0 },
    ]);

    expect(result).toEqual({
      deletableIds: ["c1", "c4"],
      usedIds: ["c2", "c3"],
    });
  });
});

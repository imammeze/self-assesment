import { describe, expect, it } from "vitest";
import {
  compareClauseCode,
  sortAssessmentQuestions,
} from "./clause-sort";

describe("compareClauseCode & sortAssessmentQuestions", () => {
  it("mengurutkan klausul secara natural per segmen angka dan menaruh non-angka di akhir", () => {
    const input = [
      { id: "q1", categoryOrder: 4, clauseCode: "7.1", sortOrder: 1 },
      { id: "q2", categoryOrder: 4, clauseCode: "7.2.1", sortOrder: 2 },
      { id: "q3", categoryOrder: 4, clauseCode: "7.2.2", sortOrder: 3 },
      { id: "q4", categoryOrder: 4, clauseCode: "7.2.2", sortOrder: 4 },
      { id: "q5", categoryOrder: 4, clauseCode: "7.3", sortOrder: 5 },
      { id: "q6", categoryOrder: 4, clauseCode: "7.4", sortOrder: 6 },
      { id: "q7", categoryOrder: 4, clauseCode: "7.5.1", sortOrder: 7 },
      { id: "q8", categoryOrder: 4, clauseCode: "7.5.3", sortOrder: 8 },
      { id: "q9", categoryOrder: 4, clauseCode: "CoI", sortOrder: 9 },
      { id: "q10", categoryOrder: 4, clauseCode: "7.3.2", sortOrder: 10 },
      { id: "q11", categoryOrder: 5, clauseCode: "8.7", sortOrder: 11 },
      { id: "q12", categoryOrder: 5, clauseCode: "8.8", sortOrder: 12 },
      { id: "q13", categoryOrder: 5, clauseCode: "8.9", sortOrder: 13 },
      { id: "q14", categoryOrder: 5, clauseCode: "8.1", sortOrder: 14 },
      { id: "q15", categoryOrder: 5, clauseCode: "8.2", sortOrder: 15 },
      { id: "q16", categoryOrder: 5, clauseCode: "8.4", sortOrder: 16 },
      { id: "q17", categoryOrder: 5, clauseCode: "8.10", sortOrder: 17 },
    ];

    const sorted = sortAssessmentQuestions(input);
    expect(sorted.map((item) => item.id)).toEqual([
      "q1", // 7.1
      "q2", // 7.2.1
      "q3", // 7.2.2 (sortOrder 3)
      "q4", // 7.2.2 (sortOrder 4)
      "q5", // 7.3
      "q10", // 7.3.2
      "q6", // 7.4
      "q7", // 7.5.1
      "q8", // 7.5.3
      "q9", // CoI (non-angka di akhir kategori)
      "q14", // 8.1
      "q15", // 8.2
      "q16", // 8.4
      "q11", // 8.7
      "q12", // 8.8
      "q13", // 8.9
      "q17", // 8.10
    ]);
  });

  it("membandingkan angka multi-digit dan awalan non-angka dengan benar", () => {
    expect(compareClauseCode("8.9", "8.10")).toBeLessThan(0);
    expect(compareClauseCode("7.3", "7.3.2")).toBeLessThan(0);
    expect(compareClauseCode("7.5.3", "CoI")).toBeLessThan(0);
    expect(compareClauseCode("CoI", "4.1")).toBeGreaterThan(0);
    expect(compareClauseCode("9.1", "10.1")).toBeLessThan(0);
  });
});

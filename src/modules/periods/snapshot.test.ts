import { describe, expect, it } from "vitest";
import {
  buildPeriodSnapshotPlan,
  makeAssessmentSnapshotKey,
  type SnapshotSourceQuestion,
} from "./snapshot";

function makeQuestion(
  overrides: Partial<SnapshotSourceQuestion> & {
    id: string;
    standardId: string;
  }
): SnapshotSourceQuestion {
  return {
    weight: 1,
    text: `Pertanyaan ${overrides.id}`,
    evidenceGuidance: null,
    allowNa: false,
    allUnits: false,
    category: { code: "CAT-1", name: "Context", sortOrder: 1 },
    clause: { code: "4.1", title: "Memahami Organisasi" },
    options: [
      { label: "Belum", score: 10, sortOrder: 1 },
      { label: "Lengkap", score: 100, sortOrder: 2 },
    ],
    targets: [],
    ...overrides,
  };
}

describe("buildPeriodSnapshotPlan", () => {
  it("menyalin snapshot assessment, pertanyaan, dan opsi hanya untuk unit yang cocok per standar", () => {
    let seq = 0;
    const plan = buildPeriodSnapshotPlan({
      periodId: "per-1",
      adminId: "admin-1",
      standardIds: ["std-9001", "std-37001"],
      auditableUnitIds: ["unit-hcm", "unit-plo", "unit-kosong"],
      generateId: () => `snap-${++seq}`,
      liveQuestions: [
        makeQuestion({
          id: "q1",
          standardId: "std-9001",
          allUnits: true,
          weight: 2,
          allowNa: true,
        }),
        makeQuestion({
          id: "q2",
          standardId: "std-9001",
          targets: [{ orgUnitId: "unit-hcm" }],
          evidenceGuidance: "SK Kebijakan",
        }),
        makeQuestion({
          id: "q3",
          standardId: "std-37001",
          targets: [{ orgUnitId: "unit-plo" }],
        }),
      ],
    });

    // std-9001 membuat 3 assessment (q1 allUnits), std-37001 membuat 1 assessment (hanya unit-plo).
    expect(plan.assessments).toHaveLength(4);
    expect(plan.questions).toHaveLength(5);
    expect(plan.options).toHaveLength(10);

    const hcm9001 = plan.assessments.find(
      (a) => a.standardId === "std-9001" && a.orgUnitId === "unit-hcm"
    );
    expect(hcm9001).toBeDefined();

    const hcm9001Questions = plan.questions.filter(
      (q) => q.assessmentId === hcm9001?.id
    );
    expect(hcm9001Questions).toHaveLength(2);
    expect(hcm9001Questions.map((q) => q.sortOrder)).toEqual([1, 2]);
    expect(hcm9001Questions[0]?.weight).toBe(2);
    expect(hcm9001Questions[0]?.allowNa).toBe(true);
    expect(hcm9001Questions[1]?.evidenceGuidance).toBe("SK Kebijakan");

    const plo37001 = plan.assessments.find(
      (a) => a.standardId === "std-37001" && a.orgUnitId === "unit-plo"
    );
    expect(plo37001).toBeDefined();
    expect(
      plan.assessments.some(
        (a) => a.standardId === "std-37001" && a.orgUnitId === "unit-hcm"
      )
    ).toBe(false);
  });

  it("mengembalikan array kosong jika tidak ada pertanyaan yang cocok dengan unit auditee", () => {
    let seq = 0;
    const plan = buildPeriodSnapshotPlan({
      periodId: "per-1",
      adminId: "admin-1",
      standardIds: ["std-1"],
      auditableUnitIds: ["unit-a"],
      generateId: () => `snap-${++seq}`,
      liveQuestions: [
        makeQuestion({
          id: "q-other",
          standardId: "std-1",
          targets: [{ orgUnitId: "unit-b" }],
        }),
      ],
    });

    expect(plan.assessments).toHaveLength(0);
    expect(plan.questions).toHaveLength(0);
    expect(plan.options).toHaveLength(0);
  });

  it("hanya membuat snapshot susulan bagi pasangan standar dan unit yang belum memiliki assessment", () => {
    let seq = 0;
    const existingKeys = new Set([
      makeAssessmentSnapshotKey("std-9001", "unit-hcm"),
      makeAssessmentSnapshotKey("std-9001", "unit-plo"),
    ]);

    const plan = buildPeriodSnapshotPlan({
      periodId: "per-1",
      adminId: "admin-1",
      standardIds: ["std-9001", "std-37001"],
      auditableUnitIds: ["unit-hcm", "unit-plo"],
      existingAssessmentKeys: existingKeys,
      generateId: () => `supp-${++seq}`,
      liveQuestions: [
        makeQuestion({
          id: "q1",
          standardId: "std-9001",
          allUnits: true,
        }),
        makeQuestion({
          id: "q2",
          standardId: "std-37001",
          targets: [{ orgUnitId: "unit-hcm" }],
        }),
      ],
    });

    expect(plan.assessments).toHaveLength(1);
    expect(plan.assessments[0]).toMatchObject({
      standardId: "std-37001",
      orgUnitId: "unit-hcm",
    });
    expect(plan.questions).toHaveLength(1);
    expect(plan.questions[0]?.sourceQuestionId).toBe("q2");
    expect(plan.options).toHaveLength(2);
  });

  it("menghasilkan plan kosong saat semua pasangan standar dan unit yang cocok sudah memiliki assessment", () => {
    let seq = 0;
    const existingKeys = new Set([
      makeAssessmentSnapshotKey("std-9001", "unit-hcm"),
    ]);

    const plan = buildPeriodSnapshotPlan({
      periodId: "per-1",
      adminId: "admin-1",
      standardIds: ["std-9001"],
      auditableUnitIds: ["unit-hcm"],
      existingAssessmentKeys: existingKeys,
      generateId: () => `supp-${++seq}`,
      liveQuestions: [
        makeQuestion({
          id: "q1",
          standardId: "std-9001",
          allUnits: true,
        }),
      ],
    });

    expect(plan.assessments).toHaveLength(0);
    expect(plan.questions).toHaveLength(0);
    expect(plan.options).toHaveLength(0);
  });
});

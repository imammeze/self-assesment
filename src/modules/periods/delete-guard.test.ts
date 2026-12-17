import { describe, expect, it } from "vitest";
import {
  getAssessmentDeleteBlockReason,
  getAssessmentDeleteWarning,
  getPeriodDeleteBlockReason,
  getPeriodDeleteWarning,
  summarizePeriodDeletionImpact,
} from "./delete-guard";

describe("period & assessment delete helpers", () => {
  it("mengizinkan hapus assessment dalam status apa pun termasuk bila sudah ada jawaban, evidence, atau temuan", () => {
    expect(
      getAssessmentDeleteBlockReason({
        status: "DRAFT",
        answersCount: 0,
        evidencesCount: 0,
        findingsCount: 0,
      })
    ).toBeNull();

    expect(
      getAssessmentDeleteBlockReason({
        status: "SUBMITTED",
        answersCount: 12,
        evidencesCount: 8,
        findingsCount: 3,
      })
    ).toBeNull();

    expect(
      getAssessmentDeleteBlockReason({
        status: "COMPLETED",
        answersCount: 25,
        evidencesCount: 20,
        findingsCount: 5,
      })
    ).toBeNull();

    expect(
      getAssessmentDeleteWarning({
        status: "DRAFT",
        answersCount: 0,
        evidencesCount: 0,
        findingsCount: 0,
      })
    ).toBeNull();

    expect(
      getAssessmentDeleteWarning({
        status: "SUBMITTED",
        answersCount: 12,
        evidencesCount: 8,
        findingsCount: 3,
      })
    ).toMatch(/12 jawaban, 8 evidence, dan 3 temuan/);
  });

  it("mengizinkan hapus periode Draf, Dibuka, maupun Ditutup beserta dampak jumlah datanya", () => {
    expect(
      getPeriodDeleteBlockReason({
        status: "DRAFT",
        assessments: [],
      })
    ).toBeNull();

    const populatedAssessments = [
      {
        status: "IN_REVIEW" as const,
        answersCount: 10,
        evidencesCount: 6,
        findingsCount: 2,
      },
      {
        status: "COMPLETED" as const,
        answersCount: 5,
        evidencesCount: 4,
        findingsCount: 1,
      },
    ];

    expect(
      getPeriodDeleteBlockReason({
        status: "OPEN",
        assessments: populatedAssessments,
      })
    ).toBeNull();

    expect(
      getPeriodDeleteBlockReason({
        status: "CLOSED",
        assessments: populatedAssessments,
      })
    ).toBeNull();

    expect(summarizePeriodDeletionImpact(populatedAssessments)).toEqual({
      assessmentsCount: 2,
      answersCount: 15,
      evidencesCount: 10,
      findingsCount: 3,
    });

    expect(
      getPeriodDeleteWarning({
        status: "DRAFT",
        assessments: [],
      })
    ).toBeNull();

    expect(
      getPeriodDeleteWarning({
        status: "OPEN",
        assessments: populatedAssessments,
      })
    ).toMatch(/2 sesi assessment, 15 jawaban, 10 evidence, dan 3 temuan/);
  });
});

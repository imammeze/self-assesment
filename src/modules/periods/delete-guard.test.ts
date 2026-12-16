import { describe, expect, it } from "vitest";
import {
  getAssessmentDeleteBlockReason,
  getPeriodDeleteBlockReason,
} from "./delete-guard";

describe("period & assessment delete guards (Opsi A)", () => {
  it("mengizinkan hapus assessment DRAFT yang masih kosong dan menolak bila sudah ada isian atau dikirim", () => {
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
        status: "DRAFT",
        answersCount: 1,
        evidencesCount: 0,
        findingsCount: 0,
      })
    ).toMatch(/jawaban, evidence, atau temuan/i);

    expect(
      getAssessmentDeleteBlockReason({
        status: "SUBMITTED",
        answersCount: 0,
        evidencesCount: 0,
        findingsCount: 0,
      })
    ).toMatch(/dikirim atau ditinjau/i);
  });

  it("mengizinkan hapus periode Draf atau periode tanpa jawaban/temuan dan menolak bila sudah ada aktivitas", () => {
    expect(
      getPeriodDeleteBlockReason({
        status: "DRAFT",
        assessments: [],
      })
    ).toBeNull();

    expect(
      getPeriodDeleteBlockReason({
        status: "OPEN",
        assessments: [
          {
            status: "DRAFT",
            answersCount: 0,
            evidencesCount: 0,
            findingsCount: 0,
          },
        ],
      })
    ).toBeNull();

    expect(
      getPeriodDeleteBlockReason({
        status: "OPEN",
        assessments: [
          {
            status: "DRAFT",
            answersCount: 2,
            evidencesCount: 1,
            findingsCount: 0,
          },
        ],
      })
    ).toMatch(/Tutup periode/i);

    expect(
      getPeriodDeleteBlockReason({
        status: "CLOSED",
        assessments: [
          {
            status: "COMPLETED",
            answersCount: 0,
            evidencesCount: 0,
            findingsCount: 0,
          },
        ],
      })
    ).toMatch(/Tutup periode/i);
  });
});

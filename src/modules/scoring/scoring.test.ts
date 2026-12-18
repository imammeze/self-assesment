import { describe, expect, it } from "vitest";
import {
  calculateCategoryScore,
  calculateCrossDepartmentCategoryAverages,
  calculateCrossDepartmentScore,
  calculateFindingPointsSummary,
  calculateOverallStandardScore,
  calculateStandardScoreComparison,
  calculateStandardScores,
  resolveEffectiveQuestionFindingStatus,
  resolveQuestionFindingPointInput,
  type QuestionScoreInput,
} from "./scoring";

function makeQuestion(overrides: Partial<QuestionScoreInput> = {}): QuestionScoreInput {
  return {
    categoryCode: "4",
    categoryName: "Context of the Organization",
    categoryOrder: 1,
    weight: 1,
    maxOptionScore: 100,
    selfScore: null,
    validatedScore: null,
    isNa: false,
    naApproved: null,
    ...overrides,
  };
}

describe("modul skoring", () => {
  it("mencocokkan angka nyata Excel lama: sheet TOP kategori Context of the Organization = 82,35", () => {
    // Asal angka: berkas Excel lama sheet MASTER QUESTION blok TOP (baris 13-97 & 1797-1806).
    // Terdapat 19 pertanyaan Context of the Organization untuk TOP:
    // 17 terjawab pada edisi 2016 dengan nilai [60, 100, 100, 100, 100, 60, 60, 60, 80, 100, 80, 100, 80, 80, 80, 80, 80]
    // (total 1400) dan 2 pertanyaan tambahan 2025 belum terjawab (null).
    // Hasil Excel lama di K15 / TOP!H3 adalah 1400 / 17 = 82.3529411764706 (tampil 82,35).
    const answeredScores = [
      60, 100, 100, 100, 100, 60, 60, 60, 80, 100, 80, 100, 80, 80, 80, 80, 80,
    ];
    const items: QuestionScoreInput[] = [
      ...answeredScores.map((score) => makeQuestion({ selfScore: score })),
      makeQuestion({ selfScore: null }),
      makeQuestion({ selfScore: null }),
    ];

    const result = calculateCategoryScore(items);

    expect(result.answeredCount).toBe(17);
    expect(result.totalQuestions).toBe(19);
    expect(result.score).toBeCloseTo(1400 / 17, 10);
    expect(result.score?.toFixed(2)).toBe("82.35");
    expect(result.scoreSource).toBe("SELF");
  });

  it("menghitung skor tertimbang dengan bobot berbeda di dalam satu kategori", () => {
    const items: QuestionScoreInput[] = [
      makeQuestion({ weight: 3, selfScore: 100, maxOptionScore: 100 }),
      makeQuestion({ weight: 1, selfScore: 20, maxOptionScore: 100 }),
    ];

    const result = calculateCategoryScore(items);

    // (3*100 + 1*20) / (3*100 + 1*100) * 100 = 320 / 400 * 100 = 80
    expect(result.score).toBe(80);
  });

  it("menormalkan skor bila nilai opsi maksimum pertanyaan bukan 100", () => {
    const items: QuestionScoreInput[] = [
      makeQuestion({ weight: 1, selfScore: 4, maxOptionScore: 5 }),
      makeQuestion({ weight: 1, selfScore: 2, maxOptionScore: 5 }),
    ];

    const result = calculateCategoryScore(items);

    // (4 + 2) / (5 + 5) * 100 = 60
    expect(result.score).toBe(60);
  });

  it("mengecualikan pertanyaan N/A yang disetujui auditor dari penyebut skor", () => {
    const items: QuestionScoreInput[] = [
      makeQuestion({ selfScore: 80 }),
      makeQuestion({ selfScore: null, isNa: true, naApproved: true }),
      // N/A yang belum disetujui tidak dihitung sebagai excludedNaCount
      makeQuestion({ selfScore: 60, isNa: true, naApproved: false }),
    ];

    const result = calculateCategoryScore(items);

    expect(result.excludedNaCount).toBe(1);
    expect(result.answeredCount).toBe(2);
    expect(result.score).toBe(70);
  });

  it("mengembalikan null bukan 0 untuk kategori tanpa pertanyaan yang terjawab", () => {
    expect(calculateCategoryScore([]).score).toBeNull();
    expect(calculateCategoryScore([makeQuestion({ selfScore: null })]).score).toBeNull();
    expect(
      calculateCategoryScore([makeQuestion({ isNa: true, naApproved: true })]).score
    ).toBeNull();
  });

  it("memprioritaskan nilai tervalidasi auditor dibanding nilai self dan melabeli sumbernya", () => {
    const items: QuestionScoreInput[] = [
      makeQuestion({ selfScore: 100, validatedScore: 60 }),
      makeQuestion({ selfScore: 80, validatedScore: null }),
    ];

    const result = calculateCategoryScore(items);

    expect(result.score).toBe(70);
    expect(result.scoreSource).toBe("MIXED");
  });

  it("menjaga presisi penuh tanpa pembulatan dini sebelum tampil", () => {
    const items: QuestionScoreInput[] = [
      makeQuestion({ selfScore: 100 }),
      makeQuestion({ selfScore: 100 }),
      makeQuestion({ selfScore: 0 }),
    ];

    const result = calculateCategoryScore(items);

    expect(result.score).toBeCloseTo(66.6666666667, 8);
    expect(result.score).not.toBe(66.67);
  });

  it("menghitung skor keseluruhan standar sebagai rata-rata skor kategori tanpa bobot antarkategori", () => {
    const items: QuestionScoreInput[] = [
      // Kategori A: 3 pertanyaan, rata-rata 100
      makeQuestion({ categoryCode: "4", categoryName: "Context", categoryOrder: 1, selfScore: 100 }),
      makeQuestion({ categoryCode: "4", categoryName: "Context", categoryOrder: 1, selfScore: 100 }),
      makeQuestion({ categoryCode: "4", categoryName: "Context", categoryOrder: 1, selfScore: 100 }),
      // Kategori B: 1 pertanyaan, skor 60
      makeQuestion({ categoryCode: "5", categoryName: "Leadership", categoryOrder: 2, selfScore: 60 }),
      // Kategori C: belum ada jawaban -> null, tidak menurunkan rata-rata
      makeQuestion({ categoryCode: "6", categoryName: "Planning", categoryOrder: 3, selfScore: null }),
    ];

    const result = calculateStandardScores(items);

    expect(result.categories).toHaveLength(3);
    expect(result.categories[2]?.score).toBeNull();
    // Rata-rata kategori (100 + 60) / 2 = 80 (bukan rata-rata 4 pertanyaan = 90)
    expect(result.overallScore).toBe(80);
  });

  it("mengabaikan departemen yang bernilai null pada perhitungan lintas departemen", () => {
    expect(calculateCrossDepartmentScore([80, null, 100, null])).toBe(90);
    expect(calculateCrossDepartmentScore([null, null])).toBeNull();
    expect(calculateOverallStandardScore([0, 100])).toBe(50);
  });

  it("menghitung poin temuan terpisah mengikuti legenda 5/4/3/2/1 tanpa angka 0", () => {
    const summary = calculateFindingPointsSummary(
      [
        { statusCode: "COMPLIANCE", point: 5 },
        { statusCode: "OFI", point: 4 },
        { statusCode: "MINOR_NC", point: 3 },
        { statusCode: "MAJOR_NC", point: 2 },
        { statusCode: "NOT_COMPLIANCE", point: 1 },
      ],
      5
    );

    expect(summary.totalAssessed).toBe(5);
    expect(summary.totalPoints).toBe(15);
    expect(summary.maxPossiblePoints).toBe(25);
    expect(summary.pointPercentage).toBe(60);
    expect(summary.countsByStatus).toEqual({
      COMPLIANCE: 1,
      OFI: 1,
      MINOR_NC: 1,
      MAJOR_NC: 1,
      NOT_COMPLIANCE: 1,
    });
  });

  it("mengembalikan persentase null bila belum ada temuan yang dinilai", () => {
    const empty = calculateFindingPointsSummary([], 5);
    expect(empty.totalAssessed).toBe(0);
    expect(empty.pointPercentage).toBeNull();
  });
});

describe("calculateCrossDepartmentCategoryAverages", () => {
  it("menghitung rata-rata skor tiap kategori lintas departemen dengan mengecualikan null", () => {
    const result = calculateCrossDepartmentCategoryAverages(
      [
        { code: "CTX", name: "Context of the organization" },
        { code: "SUP", name: "Support" },
      ],
      [
        { categoryCode: "CTX", score: 80 },
        { categoryCode: "CTX", score: 90 },
        { categoryCode: "CTX", score: null },
        { categoryCode: "SUP", score: null },
      ]
    );

    expect(result).toEqual([
      {
        categoryCode: "CTX",
        categoryName: "Context of the organization",
        averageScore: 85,
        departmentCount: 2,
      },
      {
        categoryCode: "SUP",
        categoryName: "Support",
        averageScore: null,
        departmentCount: 0,
      },
    ]);
  });
});

describe("resolveEffectiveQuestionFindingStatus", () => {
  it("memakai status temuan awal Auditee saat belum ada temuan Auditor dan memprioritaskan keputusan Auditor", () => {
    expect(
      resolveEffectiveQuestionFindingStatus({
        officialStatusCode: null,
        selfStatusCode: "OFI",
        isNa: false,
        naApproved: null,
      })
    ).toBe("OFI");

    expect(
      resolveEffectiveQuestionFindingStatus({
        officialStatusCode: "MINOR_NC",
        selfStatusCode: "COMPLIANCE",
        isNa: false,
        naApproved: null,
      })
    ).toBe("MINOR_NC");

    expect(
      resolveEffectiveQuestionFindingStatus({
        officialStatusCode: null,
        selfStatusCode: "COMPLIANCE",
        isNa: true,
        naApproved: null,
      })
    ).toBeNull();
  });
});

describe("calculateStandardScoreComparison", () => {
  it("menghitung skor sebelum dan setelah audit hanya dari butir tervalidasi serta menyertakan progresnya", () => {
    const items: QuestionScoreInput[] = [
      makeQuestion({
        categoryCode: "4",
        categoryName: "Context",
        categoryOrder: 1,
        selfScore: 100,
        validatedScore: 60,
      }),
      makeQuestion({
        categoryCode: "4",
        categoryName: "Context",
        categoryOrder: 1,
        selfScore: 80,
        validatedScore: null,
      }),
      makeQuestion({
        categoryCode: "5",
        categoryName: "Leadership",
        categoryOrder: 2,
        selfScore: 60,
        validatedScore: null,
      }),
      makeQuestion({
        categoryCode: "5",
        categoryName: "Leadership",
        categoryOrder: 2,
        selfScore: null,
        validatedScore: null,
        isNa: true,
        naApproved: true,
      }),
    ];

    const cmp = calculateStandardScoreComparison(items);

    expect(cmp.validatedCount).toBe(1);
    expect(cmp.applicableCount).toBe(3);
    expect(cmp.selfOverallScore).toBe(75); // rata-rata (90 + 60) / 2
    expect(cmp.validatedOverallScore).toBe(60); // hanya kategori 4 yang punya validasi
    expect(cmp.overallDelta).toBe(-15);
    expect(cmp.categories[0]).toMatchObject({
      categoryCode: "4",
      selfScore: 90,
      validatedScore: 60,
      delta: -30,
      validatedCount: 1,
      applicableCount: 2,
    });
    expect(cmp.categories[1]).toMatchObject({
      categoryCode: "5",
      selfScore: 60,
      validatedScore: null,
      delta: null,
      validatedCount: 0,
      applicableCount: 1,
    });
  });

  it("mengembalikan delta null saat belum ada butir tervalidasi", () => {
    const cmp = calculateStandardScoreComparison([
      makeQuestion({ selfScore: 80, validatedScore: null }),
    ]);
    expect(cmp.selfOverallScore).toBe(80);
    expect(cmp.validatedOverallScore).toBeNull();
    expect(cmp.overallDelta).toBeNull();
    expect(cmp.validatedCount).toBe(0);
    expect(cmp.applicableCount).toBe(1);
  });
});

describe("resolveQuestionFindingPointInput & source tracking", () => {
  it("memakai usulan awal auditee sebelum validasi dan menandai sumbernya secara akurat", () => {
    const pointByStatus = {
      COMPLIANCE: 5,
      OFI: 4,
      MINOR_NC: 3,
      MAJOR_NC: 2,
      NOT_COMPLIANCE: 1,
    } as const;

    const inputs = [
      resolveQuestionFindingPointInput({
        officialStatusCode: null,
        officialPoint: null,
        selfStatusCode: "OFI",
        isNa: false,
        naApproved: null,
        pointByStatus,
      }),
      resolveQuestionFindingPointInput({
        officialStatusCode: "MINOR_NC",
        officialPoint: 3,
        selfStatusCode: "COMPLIANCE",
        isNa: false,
        naApproved: null,
        pointByStatus,
      }),
    ].filter((v): v is NonNullable<typeof v> => v !== null);

    const summary = calculateFindingPointsSummary(inputs, 5);
    expect(summary.totalAssessed).toBe(2);
    expect(summary.totalPoints).toBe(7);
    expect(summary.source).toBe("MIXED");
    expect(summary.officialCount).toBe(1);
    expect(summary.selfCount).toBe(1);
  });
});

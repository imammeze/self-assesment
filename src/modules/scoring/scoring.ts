// Modul skoring murni (AGENTS.md 5.5): tanpa impor Prisma, Next, atau React.
// Seluruh perhitungan dashboard, ekspor, dan layar tinjauan wajib memakai fungsi di sini.

export type FindingStatusCode =
  | "COMPLIANCE"
  | "OFI"
  | "MINOR_NC"
  | "MAJOR_NC"
  | "NOT_COMPLIANCE";

export type ScoreSource = "VALIDATED" | "SELF" | "MIXED" | "NONE";

export type ScoreCalculationMode = "EFFECTIVE" | "SELF_ONLY" | "VALIDATED_ONLY";

export interface QuestionScoreInput {
  categoryCode: string;
  categoryName: string;
  categoryOrder: number;
  weight: number;
  maxOptionScore: number;
  selfScore: number | null;
  validatedScore: number | null;
  isNa: boolean;
  naApproved: boolean | null;
}

export interface CategoryScoreResult {
  categoryCode: string;
  categoryName: string;
  categoryOrder: number;
  score: number | null;
  answeredCount: number;
  excludedNaCount: number;
  totalQuestions: number;
  scoreSource: ScoreSource;
}

export interface StandardScoreResult {
  categories: CategoryScoreResult[];
  overallScore: number | null;
  scoreSource: ScoreSource;
}

export interface FindingPointInput {
  statusCode: FindingStatusCode;
  point: number;
  source?: "VALIDATED" | "SELF";
}

export interface FindingPointsSummary {
  totalAssessed: number;
  totalPoints: number;
  maxPossiblePoints: number;
  pointPercentage: number | null;
  countsByStatus: Record<FindingStatusCode, number>;
  source: ScoreSource;
  officialCount: number;
  selfCount: number;
}

export interface CategoryScoreComparison {
  categoryCode: string;
  categoryName: string;
  categoryOrder: number;
  selfScore: number | null;
  validatedScore: number | null;
  delta: number | null;
  validatedCount: number;
  applicableCount: number;
}

export interface StandardScoreComparisonResult {
  selfOverallScore: number | null;
  validatedOverallScore: number | null;
  overallDelta: number | null;
  validatedCount: number;
  applicableCount: number;
  categories: CategoryScoreComparison[];
}

export interface CategoryComplianceAverage {
  categoryCode: string;
  categoryName: string;
  averageScore: number | null;
  departmentCount: number;
}

// PRD 6.6: Dashboard memakai nilai tervalidasi bila ada, bila belum memakai nilai self.
export function resolveEffectiveAnswerScore(
  item: Pick<QuestionScoreInput, "selfScore" | "validatedScore">,
  mode: ScoreCalculationMode = "EFFECTIVE"
): { score: number | null; source: "VALIDATED" | "SELF" | null } {
  if (mode === "SELF_ONLY") {
    return item.selfScore !== null
      ? { score: item.selfScore, source: "SELF" }
      : { score: null, source: null };
  }
  if (mode === "VALIDATED_ONLY") {
    return item.validatedScore !== null
      ? { score: item.validatedScore, source: "VALIDATED" }
      : { score: null, source: null };
  }
  if (item.validatedScore !== null) {
    return { score: item.validatedScore, source: "VALIDATED" };
  }
  if (item.selfScore !== null) {
    return { score: item.selfScore, source: "SELF" };
  }
  return { score: null, source: null };
}

export function calculateScoreDelta(
  before: number | null,
  after: number | null
): number | null {
  if (before === null || after === null) {
    return null;
  }
  return after - before;
}

function combineSources(sources: Array<"VALIDATED" | "SELF">): ScoreSource {
  if (sources.length === 0) return "NONE";
  const hasValidated = sources.includes("VALIDATED");
  const hasSelf = sources.includes("SELF");
  if (hasValidated && hasSelf) return "MIXED";
  return hasValidated ? "VALIDATED" : "SELF";
}

// PRD 7.1:
// skor_kategori = jumlah(bobot x nilai_dipilih) / jumlah(bobot x nilai_maksimum) x 100
// Pertanyaan N/A yang disetujui dan pertanyaan belum terjawab tidak ikut penyebut.
// Kategori tanpa pertanyaan yang memenuhi syarat menghasilkan null, bukan 0.
export function calculateCategoryScore(
  items: readonly QuestionScoreInput[],
  mode: ScoreCalculationMode = "EFFECTIVE"
): {
  score: number | null;
  answeredCount: number;
  excludedNaCount: number;
  totalQuestions: number;
  scoreSource: ScoreSource;
} {
  let weightedSum = 0;
  let weightedMaxSum = 0;
  let answeredCount = 0;
  let excludedNaCount = 0;
  const usedSources: Array<"VALIDATED" | "SELF"> = [];

  for (const item of items) {
    // PRD 7.1 & K10: N/A dikecualikan dari perhitungan bila sudah disetujui auditor.
    if (item.isNa && item.naApproved === true) {
      excludedNaCount += 1;
      continue;
    }

    if (item.weight <= 0 || item.maxOptionScore <= 0) {
      continue;
    }

    const effective = resolveEffectiveAnswerScore(item, mode);
    if (effective.score === null || effective.source === null) {
      continue;
    }

    weightedSum += item.weight * effective.score;
    weightedMaxSum += item.weight * item.maxOptionScore;
    answeredCount += 1;
    usedSources.push(effective.source);
  }

  if (weightedMaxSum <= 0 || answeredCount === 0) {
    return {
      score: null,
      answeredCount: 0,
      excludedNaCount,
      totalQuestions: items.length,
      scoreSource: "NONE",
    };
  }

  // Pembulatan hanya dilakukan saat tampilan, nilai penuh dikembalikan di sini.
  return {
    score: (weightedSum / weightedMaxSum) * 100,
    answeredCount,
    excludedNaCount,
    totalQuestions: items.length,
    scoreSource: combineSources(usedSources),
  };
}

// PRD 7.1 & K4: Skor keseluruhan satu standar adalah rata-rata skor semua kategori
// yang tidak null (tanpa bobot antarkategori), sama dengan baris AVERAGE di Excel lama.
export function calculateOverallStandardScore(
  categoryScores: readonly (number | null)[]
): number | null {
  const validScores = categoryScores.filter(
    (value): value is number => value !== null && !Number.isNaN(value)
  );
  if (validScores.length === 0) {
    return null;
  }
  const sum = validScores.reduce((acc, value) => acc + value, 0);
  return sum / validScores.length;
}

export function calculateStandardScores(
  items: readonly QuestionScoreInput[],
  mode: ScoreCalculationMode = "EFFECTIVE"
): StandardScoreResult {
  const grouped = new Map<
    string,
    { categoryCode: string; categoryName: string; categoryOrder: number; items: QuestionScoreInput[] }
  >();

  for (const item of items) {
    const existing = grouped.get(item.categoryCode);
    if (existing) {
      existing.items.push(item);
    } else {
      grouped.set(item.categoryCode, {
        categoryCode: item.categoryCode,
        categoryName: item.categoryName,
        categoryOrder: item.categoryOrder,
        items: [item],
      });
    }
  }

  const categories: CategoryScoreResult[] = Array.from(grouped.values())
    .sort((a, b) => a.categoryOrder - b.categoryOrder || a.categoryName.localeCompare(b.categoryName))
    .map((group) => {
      const result = calculateCategoryScore(group.items, mode);
      return {
        categoryCode: group.categoryCode,
        categoryName: group.categoryName,
        categoryOrder: group.categoryOrder,
        ...result,
      };
    });

  const overallScore = calculateOverallStandardScore(categories.map((c) => c.score));

  const nonEmptySources = categories
    .map((c) => c.scoreSource)
    .filter((source): source is Exclude<ScoreSource, "NONE"> => source !== "NONE");

  let scoreSource: ScoreSource = "NONE";
  if (nonEmptySources.length > 0) {
    if (
      nonEmptySources.includes("MIXED") ||
      (nonEmptySources.includes("VALIDATED") && nonEmptySources.includes("SELF"))
    ) {
      scoreSource = "MIXED";
    } else {
      scoreSource = nonEmptySources[0] ?? "NONE";
    }
  }

  return {
    categories,
    overallScore,
    scoreSource,
  };
}

export function calculateStandardScoreComparison(
  items: readonly QuestionScoreInput[]
): StandardScoreComparisonResult {
  const selfResult = calculateStandardScores(items, "SELF_ONLY");
  const validatedResult = calculateStandardScores(items, "VALIDATED_ONLY");
  const validatedByCode = new Map(
    validatedResult.categories.map((cat) => [cat.categoryCode, cat])
  );

  let totalValidated = 0;
  let totalApplicable = 0;

  const categories: CategoryScoreComparison[] = selfResult.categories.map(
    (selfCat) => {
      const valCat = validatedByCode.get(selfCat.categoryCode);
      const validatedCount = valCat?.answeredCount ?? 0;
      const applicableCount = valCat
        ? Math.max(0, valCat.totalQuestions - valCat.excludedNaCount)
        : Math.max(0, selfCat.totalQuestions - selfCat.excludedNaCount);
      totalValidated += validatedCount;
      totalApplicable += applicableCount;

      const validatedScore = valCat?.score ?? null;
      return {
        categoryCode: selfCat.categoryCode,
        categoryName: selfCat.categoryName,
        categoryOrder: selfCat.categoryOrder,
        selfScore: selfCat.score,
        validatedScore,
        delta: calculateScoreDelta(selfCat.score, validatedScore),
        validatedCount,
        applicableCount,
      };
    }
  );

  return {
    selfOverallScore: selfResult.overallScore,
    validatedOverallScore: validatedResult.overallScore,
    overallDelta: calculateScoreDelta(
      selfResult.overallScore,
      validatedResult.overallScore
    ),
    validatedCount: totalValidated,
    applicableCount: totalApplicable,
    categories,
  };
}

// PRD 7.1: Skor lintas departemen adalah rata-rata departemen yang berpartisipasi.
// Departemen yang tidak memiliki pertanyaan pada suatu kategori bernilai null dan tidak ikut rata-rata.
export function calculateCrossDepartmentScore(
  departmentScores: readonly (number | null)[]
): number | null {
  return calculateOverallStandardScore(departmentScores);
}

// PRD 7.2 & K3: Poin temuan terpisah dari skor jawaban.
// Legenda bawaan: Compliance 5, OFI 4, Minor N/C 3, Major N/C 2, Not Compliance 1 (tanpa 0).
export function calculateFindingPointsSummary(
  findings: readonly FindingPointInput[],
  maxLegendPoint = 5
): FindingPointsSummary {
  const countsByStatus: Record<FindingStatusCode, number> = {
    COMPLIANCE: 0,
    OFI: 0,
    MINOR_NC: 0,
    MAJOR_NC: 0,
    NOT_COMPLIANCE: 0,
  };

  let totalPoints = 0;
  let officialCount = 0;
  let selfCount = 0;
  const usedSources: Array<"VALIDATED" | "SELF"> = [];

  for (const finding of findings) {
    countsByStatus[finding.statusCode] += 1;
    totalPoints += finding.point;
    const src = finding.source ?? "VALIDATED";
    if (src === "VALIDATED") {
      officialCount += 1;
    } else {
      selfCount += 1;
    }
    usedSources.push(src);
  }

  const totalAssessed = findings.length;
  const maxPossiblePoints = totalAssessed * maxLegendPoint;
  const pointPercentage =
    maxPossiblePoints > 0 ? (totalPoints / maxPossiblePoints) * 100 : null;

  return {
    totalAssessed,
    totalPoints,
    maxPossiblePoints,
    pointPercentage,
    countsByStatus,
    source: combineSources(usedSources),
    officialCount,
    selfCount,
  };
}

export function calculateCrossDepartmentCategoryAverages(
  categories: readonly { code: string; name: string }[],
  cells: readonly { categoryCode: string; score: number | null }[]
): CategoryComplianceAverage[] {
  return categories.map((cat) => {
    const validScores = cells
      .filter((c) => c.categoryCode === cat.code && c.score !== null)
      .map((c) => c.score as number);
    return {
      categoryCode: cat.code,
      categoryName: cat.name,
      averageScore: calculateOverallStandardScore(validScores),
      departmentCount: validScores.length,
    };
  });
}

export function createEmptyFindingStatusCounts(): Record<
  FindingStatusCode,
  number
> {
  return {
    COMPLIANCE: 0,
    OFI: 0,
    MINOR_NC: 0,
    MAJOR_NC: 0,
    NOT_COMPLIANCE: 0,
  };
}

/**
 * Menentukan status temuan efektif suatu butir untuk grafik real-time:
 * mengutamakan status temuan resmi Auditor bila sudah ada, dan memakai status awal Auditee
 * sebelum ditinjau (kecuali butir berstatus N/A yang belum ditolak).
 */
export function resolveEffectiveQuestionFindingStatus(input: {
  officialStatusCode: FindingStatusCode | null;
  selfStatusCode: FindingStatusCode | null;
  isNa: boolean;
  naApproved: boolean | null;
}): FindingStatusCode | null {
  if (input.officialStatusCode !== null) {
    return input.officialStatusCode;
  }
  if (input.isNa && input.naApproved !== false) {
    return null;
  }
  return input.selfStatusCode;
}

export function resolveQuestionFindingPointInput(input: {
  officialStatusCode: FindingStatusCode | null;
  officialPoint: number | null;
  selfStatusCode: FindingStatusCode | null;
  isNa: boolean;
  naApproved: boolean | null;
  pointByStatus: Readonly<Record<FindingStatusCode, number>>;
}): FindingPointInput | null {
  if (input.officialStatusCode !== null) {
    return {
      statusCode: input.officialStatusCode,
      point: input.officialPoint ?? input.pointByStatus[input.officialStatusCode],
      source: "VALIDATED",
    };
  }
  const effectiveSelf = resolveEffectiveQuestionFindingStatus({
    officialStatusCode: null,
    selfStatusCode: input.selfStatusCode,
    isNa: input.isNa,
    naApproved: input.naApproved,
  });
  if (effectiveSelf === null) {
    return null;
  }
  return {
    statusCode: effectiveSelf,
    point: input.pointByStatus[effectiveSelf],
    source: "SELF",
  };
}

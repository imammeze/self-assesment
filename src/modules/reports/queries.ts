import { db } from "@/lib/db";
import {
  canAccessMonitoringDashboard,
  evaluateAssessmentAccess,
  type SessionUser,
} from "@/lib/rbac";
import {
  evaluateAuditeeQuestionCompletion,
  sortAssessmentQuestions,
} from "@/modules/assessments";
import { resolveOrgUnitPathNames } from "@/modules/organization";
import { syncExpiredOpenPeriods } from "@/modules/periods";
import {
  DEFAULT_FINDING_POINTS,
  type AssessmentStatusKey,
  type FindingFollowUpStatusKey,
  type FindingStatusKey,
} from "@/lib/labels";
import {
  calculateCrossDepartmentCategoryAverages,
  calculateCrossDepartmentScore,
  calculateFindingPointsSummary,
  calculateScoreDelta,
  calculateStandardScoreComparison,
  calculateStandardScores,
  createEmptyFindingStatusCounts,
  resolveEffectiveQuestionFindingStatus,
  resolveQuestionFindingPointInput,
  type CategoryComplianceAverage,
  type FindingPointInput,
  type ScoreSource,
} from "@/modules/scoring";

export interface HeatmapCell {
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  assessmentId: string;
  categoryCode: string;
  categoryName: string;
  score: number | null;
  answeredCount: number;
  applicableCount: number;
  scoreSource: ScoreSource;
}

export interface DepartmentFindingStatusCounts {
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  counts: Record<FindingStatusKey, number>;
}

export interface AdminDepartmentSummary {
  id: string;
  code: string;
  name: string;
  assessmentId: string;
  overallScore: number | null;
  selfOverallScore: number | null;
  validatedOverallScore: number | null;
  overallDelta: number | null;
  validatedCount: number;
  applicableCount: number;
  status: AssessmentStatusKey;
}

export interface AdminLiveChartsPayload {
  periodId: string | null;
  periodName: string | null;
  periodYear: number | null;
  standardId: string | null;
  standardCode: string | null;
  standardName: string | null;
  overallCrossDepartmentScore: number | null;
  overallCrossDepartmentSelfScore: number | null;
  overallCrossDepartmentValidatedScore: number | null;
  overallCrossDepartmentDelta: number | null;
  categoryRadar: CategoryComplianceAverage[];
  selfCategoryRadar: CategoryComplianceAverage[];
  validatedCategoryRadar: CategoryComplianceAverage[];
  findingByDepartment: DepartmentFindingStatusCounts[];
  findingSummary: ReturnType<typeof calculateFindingPointsSummary>;
  selfFindingSummary: ReturnType<typeof calculateFindingPointsSummary>;
  validatedFindingSummary: ReturnType<typeof calculateFindingPointsSummary>;
  updatedAt: string;
}

export interface AdminDashboardData {
  periods: Array<{ id: string; name: string; year: number; status: string }>;
  standards: Array<{ id: string; code: string; name: string }>;
  selectedPeriodId: string | null;
  selectedStandardId: string | null;
  selectedPeriodName: string | null;
  selectedPeriodYear: number | null;
  selectedStandardCode: string | null;
  selectedStandardName: string | null;
  scoreSource: ScoreSource;
  overallCrossDepartmentScore: number | null;
  overallCrossDepartmentSelfScore: number | null;
  overallCrossDepartmentValidatedScore: number | null;
  overallCrossDepartmentDelta: number | null;
  totalValidatedCount: number;
  totalApplicableCount: number;
  categories: Array<{ code: string; name: string }>;
  departments: AdminDepartmentSummary[];
  cells: HeatmapCell[];
  lowestCells: HeatmapCell[];
  categoryRadar: CategoryComplianceAverage[];
  selfCategoryRadar: CategoryComplianceAverage[];
  validatedCategoryRadar: CategoryComplianceAverage[];
  findingByDepartment: DepartmentFindingStatusCounts[];
  periodTrend: Array<{
    periodId: string;
    periodName: string;
    overallScore: number | null;
  }>;
  findingSummary: ReturnType<typeof calculateFindingPointsSummary>;
  selfFindingSummary: ReturnType<typeof calculateFindingPointsSummary>;
  validatedFindingSummary: ReturnType<typeof calculateFindingPointsSummary>;
  overdueFindings: Array<{
    id: string;
    assessmentId: string;
    orgUnitId: string;
    departmentCode: string;
    standardCode: string;
    clauseCode: string;
    statusCode: FindingStatusKey;
    statusLabel: string;
    point: number;
    dueDate: string;
    picName: string | null;
    followUpStatus: FindingFollowUpStatusKey;
  }>;
}

async function fetchAdminPeriodAssessments(periodId: string, standardId: string) {
  return db.assessment.findMany({
    where: { periodId, standardId },
    orderBy: { orgUnit: { code: "asc" } },
    select: {
      id: true,
      status: true,
      orgUnit: { select: { id: true, code: true, name: true } },
      questions: {
        orderBy: [{ categoryOrder: "asc" }, { sortOrder: "asc" }],
        select: {
          categoryCode: true,
          categoryName: true,
          categoryOrder: true,
          weight: true,
          options: { select: { score: true } },
          answer: {
            select: {
              isNa: true,
              naApproved: true,
              selfFindingStatusCode: true,
              selfOption: { select: { score: true } },
              validatedOption: { select: { score: true } },
              finding: {
                select: {
                  pointSnapshot: true,
                  statusConfig: { select: { code: true } },
                },
              },
            },
          },
        },
      },
    },
  });
}

interface FindingPointLegend {
  pointByStatus: Record<FindingStatusKey, number>;
  maxPoint: number;
}

async function loadFindingPointLegend(): Promise<FindingPointLegend> {
  const configs = await db.findingStatusConfig.findMany({
    select: { code: true, point: true },
  });
  const pointByStatus: Record<FindingStatusKey, number> = {
    ...DEFAULT_FINDING_POINTS,
  };
  for (const cfg of configs) {
    pointByStatus[cfg.code] = cfg.point;
  }
  const maxPoint = Math.max(1, ...Object.values(pointByStatus));
  return { pointByStatus, maxPoint };
}

function buildAdminAssessmentMetrics(
  assessments: Awaited<ReturnType<typeof fetchAdminPeriodAssessments>>,
  legend: FindingPointLegend
) {
  const categoryMap = new Map<
    string,
    { code: string; name: string; order: number }
  >();
  const cells: HeatmapCell[] = [];
  const selfCategoryCells: Array<{ categoryCode: string; score: number | null }> = [];
  const validatedCategoryCells: Array<{ categoryCode: string; score: number | null }> = [];
  const departments: AdminDepartmentSummary[] = [];
  const findingInputs: FindingPointInput[] = [];
  const selfFindingInputs: FindingPointInput[] = [];
  const validatedFindingInputs: FindingPointInput[] = [];
  const findingByDepartment: DepartmentFindingStatusCounts[] = [];
  const sourceCollector = new Set<ScoreSource>();

  for (const asm of assessments) {
    const deptFindingCounts = createEmptyFindingStatusCounts();

    const scoreInputs = asm.questions.map((q) => {
      if (!categoryMap.has(q.categoryCode)) {
        categoryMap.set(q.categoryCode, {
          code: q.categoryCode,
          name: q.categoryName,
          order: q.categoryOrder,
        });
      }
      const maxOpt = q.options.reduce((acc, o) => Math.max(acc, o.score), 0);
      const ans = q.answer;

      const findingInput = resolveQuestionFindingPointInput({
        officialStatusCode: ans?.finding?.statusConfig.code ?? null,
        officialPoint: ans?.finding?.pointSnapshot ?? null,
        selfStatusCode: ans?.selfFindingStatusCode ?? null,
        isNa: ans?.isNa ?? false,
        naApproved: ans?.naApproved ?? null,
        pointByStatus: legend.pointByStatus,
      });
      if (findingInput) {
        findingInputs.push(findingInput);
      }

      const selfFindingInput = resolveQuestionFindingPointInput({
        officialStatusCode: null,
        officialPoint: null,
        selfStatusCode: ans?.selfFindingStatusCode ?? null,
        isNa: ans?.isNa ?? false,
        naApproved: ans?.naApproved ?? null,
        pointByStatus: legend.pointByStatus,
      });
      if (selfFindingInput) {
        selfFindingInputs.push(selfFindingInput);
      }

      if (ans?.finding) {
        validatedFindingInputs.push({
          statusCode: ans.finding.statusConfig.code,
          point: ans.finding.pointSnapshot,
          source: "VALIDATED",
        });
      }

      const effectiveStatus = resolveEffectiveQuestionFindingStatus({
        officialStatusCode: ans?.finding?.statusConfig.code ?? null,
        selfStatusCode: ans?.selfFindingStatusCode ?? null,
        isNa: ans?.isNa ?? false,
        naApproved: ans?.naApproved ?? null,
      });
      if (effectiveStatus !== null) {
        deptFindingCounts[effectiveStatus] += 1;
      }

      return {
        categoryCode: q.categoryCode,
        categoryName: q.categoryName,
        categoryOrder: q.categoryOrder,
        weight: q.weight,
        maxOptionScore: maxOpt,
        selfScore: ans?.selfOption?.score ?? null,
        validatedScore: ans?.validatedOption?.score ?? null,
        isNa: ans?.isNa ?? false,
        naApproved: ans?.naApproved ?? null,
      };
    });

    const stdScore = calculateStandardScores(scoreInputs);
    const comparison = calculateStandardScoreComparison(scoreInputs);
    if (stdScore.scoreSource !== "NONE") {
      sourceCollector.add(stdScore.scoreSource);
    }

    departments.push({
      id: asm.orgUnit.id,
      code: asm.orgUnit.code,
      name: asm.orgUnit.name,
      assessmentId: asm.id,
      overallScore: stdScore.overallScore,
      selfOverallScore: comparison.selfOverallScore,
      validatedOverallScore: comparison.validatedOverallScore,
      overallDelta: comparison.overallDelta,
      validatedCount: comparison.validatedCount,
      applicableCount: comparison.applicableCount,
      status: asm.status,
    });

    for (const cmpCat of comparison.categories) {
      selfCategoryCells.push({
        categoryCode: cmpCat.categoryCode,
        score: cmpCat.selfScore,
      });
      validatedCategoryCells.push({
        categoryCode: cmpCat.categoryCode,
        score: cmpCat.validatedScore,
      });
    }

    findingByDepartment.push({
      departmentId: asm.orgUnit.id,
      departmentCode: asm.orgUnit.code,
      departmentName: asm.orgUnit.name,
      counts: deptFindingCounts,
    });

    for (const cat of stdScore.categories) {
      cells.push({
        departmentId: asm.orgUnit.id,
        departmentCode: asm.orgUnit.code,
        departmentName: asm.orgUnit.name,
        assessmentId: asm.id,
        categoryCode: cat.categoryCode,
        categoryName: cat.categoryName,
        score: cat.score,
        answeredCount: cat.answeredCount,
        applicableCount: cat.totalQuestions - cat.excludedNaCount,
        scoreSource: cat.scoreSource,
      });
    }
  }

  const categories = Array.from(categoryMap.values())
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    .map((c) => ({ code: c.code, name: c.name }));

  // Lengkapi sel n/a untuk departemen yang tidak memiliki pertanyaan pada kategori tertentu
  const cellLookup = new Set(
    cells.map((c) => `${c.departmentId}::${c.categoryCode}`)
  );
  for (const dept of departments) {
    for (const cat of categories) {
      const key = `${dept.id}::${cat.code}`;
      if (!cellLookup.has(key)) {
        cells.push({
          departmentId: dept.id,
          departmentCode: dept.code,
          departmentName: dept.name,
          assessmentId: dept.assessmentId,
          categoryCode: cat.code,
          categoryName: cat.name,
          score: null,
          answeredCount: 0,
          applicableCount: 0,
          scoreSource: "NONE",
        });
      }
    }
  }

  const lowestCells = cells
    .filter((c) => c.score !== null)
    .sort((a, b) => (a.score ?? 999) - (b.score ?? 999))
    .slice(0, 5);

  const overallCrossDepartmentScore = calculateCrossDepartmentScore(
    departments.map((d) => d.overallScore)
  );
  const overallCrossDepartmentSelfScore = calculateCrossDepartmentScore(
    departments.map((d) => d.selfOverallScore)
  );
  const overallCrossDepartmentValidatedScore = calculateCrossDepartmentScore(
    departments.map((d) => d.validatedOverallScore)
  );
  const overallCrossDepartmentDelta = calculateScoreDelta(
    overallCrossDepartmentSelfScore,
    overallCrossDepartmentValidatedScore
  );
  const totalValidatedCount = departments.reduce(
    (sum, d) => sum + d.validatedCount,
    0
  );
  const totalApplicableCount = departments.reduce(
    (sum, d) => sum + d.applicableCount,
    0
  );

  const categoryRadar = calculateCrossDepartmentCategoryAverages(categories, cells);
  const selfCategoryRadar = calculateCrossDepartmentCategoryAverages(
    categories,
    selfCategoryCells
  );
  const validatedCategoryRadar = calculateCrossDepartmentCategoryAverages(
    categories,
    validatedCategoryCells
  );

  let scoreSource: ScoreSource = "NONE";
  if (
    sourceCollector.has("MIXED") ||
    (sourceCollector.has("VALIDATED") && sourceCollector.has("SELF"))
  ) {
    scoreSource = "MIXED";
  } else if (sourceCollector.has("VALIDATED")) {
    scoreSource = "VALIDATED";
  } else if (sourceCollector.has("SELF")) {
    scoreSource = "SELF";
  }

  return {
    categories,
    departments,
    cells,
    lowestCells,
    categoryRadar,
    selfCategoryRadar,
    validatedCategoryRadar,
    findingByDepartment,
    overallCrossDepartmentScore,
    overallCrossDepartmentSelfScore,
    overallCrossDepartmentValidatedScore,
    overallCrossDepartmentDelta,
    totalValidatedCount,
    totalApplicableCount,
    scoreSource,
    findingSummary: calculateFindingPointsSummary(findingInputs, legend.maxPoint),
    selfFindingSummary: calculateFindingPointsSummary(
      selfFindingInputs,
      legend.maxPoint
    ),
    validatedFindingSummary: calculateFindingPointsSummary(
      validatedFindingInputs,
      legend.maxPoint
    ),
  };
}

export async function getAdminLiveChartsData(
  user: SessionUser,
  filter: { periodId?: string; standardId?: string }
): Promise<AdminLiveChartsPayload> {
  if (!canAccessMonitoringDashboard(user)) {
    throw new Error("Akses ditolak.");
  }

  await syncExpiredOpenPeriods();

  const [periods, standards, legend] = await Promise.all([
    db.period.findMany({
      where: { status: { in: ["OPEN", "CLOSED"] } },
      orderBy: [{ year: "desc" }, { startDate: "desc" }],
      select: {
        id: true,
        name: true,
        year: true,
        standards: { select: { standardId: true } },
      },
    }),
    db.isoStandard.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
    loadFindingPointLegend(),
  ]);

  const selectedPeriod =
    periods.find((p) => p.id === filter.periodId) ?? periods[0] ?? null;
  const periodStandardIds = new Set(
    selectedPeriod?.standards.map((s) => s.standardId) ?? []
  );
  const selectedStandard =
    standards.find((s) => s.id === filter.standardId) ??
    standards.find((s) => periodStandardIds.has(s.id)) ??
    standards[0] ??
    null;

  const emptySummary = calculateFindingPointsSummary([], legend.maxPoint);

  if (!selectedPeriod || !selectedStandard) {
    return {
      periodId: selectedPeriod?.id ?? null,
      periodName: selectedPeriod?.name ?? null,
      periodYear: selectedPeriod?.year ?? null,
      standardId: selectedStandard?.id ?? null,
      standardCode: selectedStandard?.code ?? null,
      standardName: selectedStandard?.name ?? null,
      overallCrossDepartmentScore: null,
      overallCrossDepartmentSelfScore: null,
      overallCrossDepartmentValidatedScore: null,
      overallCrossDepartmentDelta: null,
      categoryRadar: [],
      selfCategoryRadar: [],
      validatedCategoryRadar: [],
      findingByDepartment: [],
      findingSummary: emptySummary,
      selfFindingSummary: emptySummary,
      validatedFindingSummary: emptySummary,
      updatedAt: new Date().toISOString(),
    };
  }

  const assessments = await fetchAdminPeriodAssessments(
    selectedPeriod.id,
    selectedStandard.id
  );
  const metrics = buildAdminAssessmentMetrics(assessments, legend);

  return {
    periodId: selectedPeriod.id,
    periodName: selectedPeriod.name,
    periodYear: selectedPeriod.year,
    standardId: selectedStandard.id,
    standardCode: selectedStandard.code,
    standardName: selectedStandard.name,
    overallCrossDepartmentScore: metrics.overallCrossDepartmentScore,
    overallCrossDepartmentSelfScore: metrics.overallCrossDepartmentSelfScore,
    overallCrossDepartmentValidatedScore:
      metrics.overallCrossDepartmentValidatedScore,
    overallCrossDepartmentDelta: metrics.overallCrossDepartmentDelta,
    categoryRadar: metrics.categoryRadar,
    selfCategoryRadar: metrics.selfCategoryRadar,
    validatedCategoryRadar: metrics.validatedCategoryRadar,
    findingByDepartment: metrics.findingByDepartment,
    findingSummary: metrics.findingSummary,
    selfFindingSummary: metrics.selfFindingSummary,
    validatedFindingSummary: metrics.validatedFindingSummary,
    updatedAt: new Date().toISOString(),
  };
}

export async function getAdminDashboardData(
  user: SessionUser,
  filter: { periodId?: string; standardId?: string }
): Promise<AdminDashboardData> {
  if (!canAccessMonitoringDashboard(user)) {
    throw new Error("Akses ditolak.");
  }

  await syncExpiredOpenPeriods();

  const [periods, standards, legend] = await Promise.all([
    db.period.findMany({
      where: { status: { in: ["OPEN", "CLOSED"] } },
      orderBy: [{ year: "desc" }, { startDate: "desc" }],
      select: {
        id: true,
        name: true,
        year: true,
        status: true,
        standards: { select: { standardId: true } },
      },
    }),
    db.isoStandard.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
    loadFindingPointLegend(),
  ]);

  const selectedPeriod =
    periods.find((p) => p.id === filter.periodId) ?? periods[0] ?? null;
  const periodStandardIds = new Set(
    selectedPeriod?.standards.map((s) => s.standardId) ?? []
  );
  const selectedStandard =
    standards.find((s) => s.id === filter.standardId) ??
    standards.find((s) => periodStandardIds.has(s.id)) ??
    standards[0] ??
    null;

  const emptySummary = calculateFindingPointsSummary([], legend.maxPoint);

  if (!selectedPeriod || !selectedStandard) {
    return {
      periods,
      standards,
      selectedPeriodId: selectedPeriod?.id ?? null,
      selectedStandardId: selectedStandard?.id ?? null,
      selectedPeriodName: selectedPeriod?.name ?? null,
      selectedPeriodYear: selectedPeriod?.year ?? null,
      selectedStandardCode: selectedStandard?.code ?? null,
      selectedStandardName: selectedStandard?.name ?? null,
      scoreSource: "NONE",
      overallCrossDepartmentScore: null,
      overallCrossDepartmentSelfScore: null,
      overallCrossDepartmentValidatedScore: null,
      overallCrossDepartmentDelta: null,
      totalValidatedCount: 0,
      totalApplicableCount: 0,
      categories: [],
      departments: [],
      cells: [],
      lowestCells: [],
      categoryRadar: [],
      selfCategoryRadar: [],
      validatedCategoryRadar: [],
      findingByDepartment: [],
      periodTrend: [],
      findingSummary: emptySummary,
      selfFindingSummary: emptySummary,
      validatedFindingSummary: emptySummary,
      overdueFindings: [],
    };
  }

  // Tren lintas periode untuk standar terpilih (maks 6 periode terakhir)
  const trendPeriods = periods.slice(0, 6).reverse();
  const otherTrendPeriodIds = trendPeriods
    .map((p) => p.id)
    .filter((id) => id !== selectedPeriod.id);

  // Temuan lewat tenggat (semua periode aktif/terbuka)
  const todayUtc = new Date();
  todayUtc.setUTCHours(0, 0, 0, 0);

  const [assessments, trendAssessments, overdueRows] = await Promise.all([
    fetchAdminPeriodAssessments(selectedPeriod.id, selectedStandard.id),
    otherTrendPeriodIds.length > 0
      ? db.assessment.findMany({
          where: {
            periodId: { in: otherTrendPeriodIds },
            standardId: selectedStandard.id,
          },
          select: {
            periodId: true,
            questions: {
              select: {
                categoryCode: true,
                categoryName: true,
                categoryOrder: true,
                weight: true,
                options: { select: { score: true } },
                answer: {
                  select: {
                    isNa: true,
                    naApproved: true,
                    selfOption: { select: { score: true } },
                    validatedOption: { select: { score: true } },
                  },
                },
              },
            },
          },
        })
      : Promise.resolve([]),
    db.finding.findMany({
      where: {
        followUpStatus: { not: "CLOSED" },
        dueDate: { lt: todayUtc },
      },
      orderBy: { dueDate: "asc" },
      take: 25,
      select: {
        id: true,
        pointSnapshot: true,
        dueDate: true,
        picName: true,
        followUpStatus: true,
        statusConfig: { select: { code: true, label: true } },
        answer: {
          select: {
            assessmentQuestion: {
              select: {
                clauseCode: true,
                assessment: {
                  select: {
                    id: true,
                    orgUnit: { select: { id: true, code: true } },
                    standard: { select: { code: true } },
                  },
                },
              },
            },
          },
        },
      },
    }),
  ]);

  const {
    categories,
    departments,
    cells,
    lowestCells,
    categoryRadar,
    selfCategoryRadar,
    validatedCategoryRadar,
    findingByDepartment,
    overallCrossDepartmentScore,
    overallCrossDepartmentSelfScore,
    overallCrossDepartmentValidatedScore,
    overallCrossDepartmentDelta,
    totalValidatedCount,
    totalApplicableCount,
    scoreSource,
    findingSummary,
    selfFindingSummary,
    validatedFindingSummary,
  } = buildAdminAssessmentMetrics(assessments, legend);

  const periodTrend = trendPeriods.map((p) => {
    if (p.id === selectedPeriod.id) {
      return {
        periodId: p.id,
        periodName: p.name,
        overallScore: overallCrossDepartmentScore,
      };
    }

    const pAsms = trendAssessments.filter((a) => a.periodId === p.id);
    const deptScores = pAsms.map((asm) => {
      const inputs = asm.questions.map((q) => ({
        categoryCode: q.categoryCode,
        categoryName: q.categoryName,
        categoryOrder: q.categoryOrder,
        weight: q.weight,
        maxOptionScore: q.options.reduce((acc, o) => Math.max(acc, o.score), 0),
        selfScore: q.answer?.selfOption?.score ?? null,
        validatedScore: q.answer?.validatedOption?.score ?? null,
        isNa: q.answer?.isNa ?? false,
        naApproved: q.answer?.naApproved ?? null,
      }));
      return calculateStandardScores(inputs).overallScore;
    });
    return {
      periodId: p.id,
      periodName: p.name,
      overallScore: calculateCrossDepartmentScore(deptScores),
    };
  });

  const overdueFindings = overdueRows.map((row) => ({
    id: row.id,
    assessmentId: row.answer.assessmentQuestion.assessment.id,
    orgUnitId: row.answer.assessmentQuestion.assessment.orgUnit.id,
    departmentCode: row.answer.assessmentQuestion.assessment.orgUnit.code,
    standardCode: row.answer.assessmentQuestion.assessment.standard.code,
    clauseCode: row.answer.assessmentQuestion.clauseCode,
    statusCode: row.statusConfig.code,
    statusLabel: row.statusConfig.label,
    point: row.pointSnapshot,
    dueDate: row.dueDate ? row.dueDate.toISOString() : "",
    picName: row.picName,
    followUpStatus: row.followUpStatus,
  }));

  return {
    periods,
    standards,
    selectedPeriodId: selectedPeriod.id,
    selectedStandardId: selectedStandard.id,
    selectedPeriodName: selectedPeriod.name,
    selectedPeriodYear: selectedPeriod.year,
    selectedStandardCode: selectedStandard.code,
    selectedStandardName: selectedStandard.name,
    scoreSource,
    overallCrossDepartmentScore,
    overallCrossDepartmentSelfScore,
    overallCrossDepartmentValidatedScore,
    overallCrossDepartmentDelta,
    totalValidatedCount,
    totalApplicableCount,
    categories,
    departments,
    cells,
    lowestCells,
    categoryRadar,
    selfCategoryRadar,
    validatedCategoryRadar,
    findingByDepartment,
    periodTrend,
    findingSummary,
    selfFindingSummary,
    validatedFindingSummary,
    overdueFindings,
  };
}

export interface AuditeeAssessmentResultSummary {
  overallScore: number | null;
  selfOverallScore: number | null;
  validatedOverallScore: number | null;
  overallDelta: number | null;
  validatedCount: number;
  applicableCount: number;
  scoreSource: ScoreSource;
  categories: Array<{
    categoryCode: string;
    categoryName: string;
    score: number | null;
    selfScore: number | null;
    validatedScore: number | null;
    delta: number | null;
    validatedCount: number;
    applicableCount: number;
  }>;
  findingCounts: Record<FindingStatusKey, number>;
  findingSource: ScoreSource;
  officialFindingCount: number;
  selfFindingCount: number;
}

const AUDITEE_ASSESSMENT_INCLUDE = {
  period: { select: { id: true, name: true, year: true, status: true } },
  standard: { select: { id: true, code: true, name: true, version: true } },
  orgUnit: {
    select: {
      type: true,
      code: true,
      name: true,
      parent: {
        select: {
          type: true,
          name: true,
          parent: { select: { type: true, name: true } },
        },
      },
    },
  },
  auditors: {
    orderBy: { slot: "asc" as const },
    include: { user: { select: { id: true, name: true } } },
  },
  questions: {
    orderBy: [{ categoryOrder: "asc" as const }, { sortOrder: "asc" as const }],
    include: {
      options: { select: { score: true } },
      answer: {
        include: {
          selfOption: { select: { score: true } },
          validatedOption: { select: { score: true } },
          evidences: { select: { id: true, isRejected: true } },
          finding: {
            select: { statusConfig: { select: { code: true } } },
          },
        },
      },
    },
  },
};

type AuditeeAssessmentRow = Awaited<
  ReturnType<
    typeof db.assessment.findMany<{ include: typeof AUDITEE_ASSESSMENT_INCLUDE }>
  >
>[number];

function formatAuditeeSession(user: SessionUser, asm: AuditeeAssessmentRow) {
  const categoryMap = new Map<
    string,
    {
      categoryCode: string;
      categoryName: string;
      total: number;
      answered: number;
      withEvidence: number;
    }
  >();

  let firstIncompleteQuestionId: string | null = null;
  const sortedQuestions = sortAssessmentQuestions(asm.questions);

  for (const q of sortedQuestions) {
    const entry = categoryMap.get(q.categoryCode) ?? {
      categoryCode: q.categoryCode,
      categoryName: q.categoryName,
      total: 0,
      answered: 0,
      withEvidence: 0,
    };
    entry.total += 1;

    const activeEvidenceCount =
      q.answer?.evidences.filter((e) => !e.isRejected).length ?? 0;
    const comp = evaluateAuditeeQuestionCompletion({
      isNa: q.answer?.isNa ?? false,
      naReason: q.answer?.naReason ?? null,
      allowNa: q.allowNa,
      selfOptionId: q.answer?.selfOptionId ?? null,
      selfFindingStatusCode: q.answer?.selfFindingStatusCode ?? null,
      selfMitigationPlan: q.answer?.selfMitigationPlan ?? null,
      selfNcaDate: q.answer?.selfNcaDate ?? null,
      selfDueDate: q.answer?.selfDueDate ?? null,
      activeEvidenceCount,
    });

    if (comp.hasChoiceOrNa) entry.answered += 1;
    if (comp.complete) {
      entry.withEvidence += 1;
    } else if (!firstIncompleteQuestionId) {
      firstIncompleteQuestionId = q.id;
    }

    categoryMap.set(q.categoryCode, entry);
  }

  const access = evaluateAssessmentAccess(user, {
    id: asm.id,
    orgUnitId: asm.orgUnitId,
    status: asm.status,
    periodStatus: asm.period.status,
    auditorUserIds: asm.auditors.map((a) => a.userId),
  });

  let resultSummary: AuditeeAssessmentResultSummary | null = null;
  if (access.canSeeResultSummary) {
    const findingCounts = createEmptyFindingStatusCounts();
    let officialFindingCount = 0;
    let selfFindingCount = 0;
    const scoreInputs = sortedQuestions.map((q) => {
      const ans = q.answer;
      const effectiveStatus = resolveEffectiveQuestionFindingStatus({
        officialStatusCode: ans?.finding?.statusConfig.code ?? null,
        selfStatusCode: ans?.selfFindingStatusCode ?? null,
        isNa: ans?.isNa ?? false,
        naApproved: ans?.naApproved ?? null,
      });
      if (effectiveStatus !== null) {
        findingCounts[effectiveStatus] += 1;
        if (ans?.finding) {
          officialFindingCount += 1;
        } else {
          selfFindingCount += 1;
        }
      }
      return {
        categoryCode: q.categoryCode,
        categoryName: q.categoryName,
        categoryOrder: q.categoryOrder,
        weight: q.weight,
        maxOptionScore: q.options.reduce((acc, o) => Math.max(acc, o.score), 0),
        selfScore: ans?.selfOption?.score ?? null,
        validatedScore: ans?.validatedOption?.score ?? null,
        isNa: ans?.isNa ?? false,
        naApproved: ans?.naApproved ?? null,
      };
    });

    const stdScore = calculateStandardScores(scoreInputs);
    const comparison = calculateStandardScoreComparison(scoreInputs);
    const comparisonByCode = new Map(
      comparison.categories.map((cat) => [cat.categoryCode, cat])
    );

    let findingSource: ScoreSource = "NONE";
    if (officialFindingCount > 0 && selfFindingCount > 0) {
      findingSource = "MIXED";
    } else if (officialFindingCount > 0) {
      findingSource = "VALIDATED";
    } else if (selfFindingCount > 0) {
      findingSource = "SELF";
    }

    resultSummary = {
      overallScore: stdScore.overallScore,
      selfOverallScore: comparison.selfOverallScore,
      validatedOverallScore: comparison.validatedOverallScore,
      overallDelta: comparison.overallDelta,
      validatedCount: comparison.validatedCount,
      applicableCount: comparison.applicableCount,
      scoreSource: stdScore.scoreSource,
      categories: stdScore.categories.map((cat) => {
        const cmp = comparisonByCode.get(cat.categoryCode);
        return {
          categoryCode: cat.categoryCode,
          categoryName: cat.categoryName,
          score: cat.score,
          selfScore: cmp?.selfScore ?? null,
          validatedScore: cmp?.validatedScore ?? null,
          delta: cmp?.delta ?? null,
          validatedCount: cmp?.validatedCount ?? 0,
          applicableCount: cmp?.applicableCount ?? 0,
        };
      }),
      findingCounts,
      findingSource,
      officialFindingCount,
      selfFindingCount,
    };
  }

  const { directorateName, divisionName } = resolveOrgUnitPathNames(asm.orgUnit);

  return {
    id: asm.id,
    status: asm.status,
    periodName: asm.period.name,
    periodYear: asm.period.year,
    periodStatus: asm.period.status,
    standardCode: asm.standard.code,
    standardVersion: asm.standard.version,
    orgUnitType: asm.orgUnit.type,
    departmentCode: asm.orgUnit.code,
    departmentName: asm.orgUnit.name,
    directorateName,
    divisionName,
    auditorNames:
      asm.auditors.map((a) => a.user.name).join(", ") || "Belum ditetapkan",
    auditDate: asm.auditDate ? asm.auditDate.toISOString() : null,
    location: asm.location,
    room: asm.room,
    firstIncompleteQuestionId,
    categories: Array.from(categoryMap.values()),
    resultSummary,
  };
}

export type AuditeeSessionItem = ReturnType<typeof formatAuditeeSession>;

export async function getAuditeeSessionDetailForUser(
  user: SessionUser,
  sessionId: string
): Promise<AuditeeSessionItem | null> {
  if (user.orgUnitIds.length === 0) {
    return null;
  }

  await syncExpiredOpenPeriods();

  const row = await db.assessment.findFirst({
    where: {
      id: sessionId,
      orgUnitId: { in: user.orgUnitIds },
      period: { status: { in: ["OPEN", "CLOSED"] } },
    },
    include: AUDITEE_ASSESSMENT_INCLUDE,
  });

  if (!row) {
    return null;
  }

  return formatAuditeeSession(user, row);
}

export async function getAuditeeDashboardData(user: SessionUser) {
  if (user.orgUnitIds.length === 0) {
    return { assessments: [] as AuditeeSessionItem[], openFindings: [] };
  }

  await syncExpiredOpenPeriods();

  const assessments = await db.assessment.findMany({
    where: {
      orgUnitId: { in: user.orgUnitIds },
      period: { status: { in: ["OPEN", "CLOSED"] } },
    },
    orderBy: [{ period: { year: "desc" } }, { standard: { code: "asc" } }],
    include: AUDITEE_ASSESSMENT_INCLUDE,
  });

  const openFindingsRows = await db.finding.findMany({
    where: {
      followUpStatus: { not: "CLOSED" },
      answer: {
        assessmentQuestion: {
          assessment: { orgUnitId: { in: user.orgUnitIds } },
        },
      },
    },
    orderBy: { dueDate: "asc" },
    take: 20,
    include: {
      statusConfig: true,
      answer: {
        include: {
          assessmentQuestion: {
            include: {
              assessment: {
                include: {
                  orgUnit: { select: { code: true } },
                  standard: { select: { code: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  const formattedAssessments = assessments.map((asm) =>
    formatAuditeeSession(user, asm)
  );

  const openFindings = openFindingsRows.map((row) => ({
    id: row.id,
    assessmentId: row.answer.assessmentQuestion.assessment.id,
    departmentCode: row.answer.assessmentQuestion.assessment.orgUnit.code,
    standardCode: row.answer.assessmentQuestion.assessment.standard.code,
    clauseCode: row.answer.assessmentQuestion.clauseCode,
    statusCode: row.statusConfig.code,
    statusLabel: row.statusConfig.label,
    point: row.pointSnapshot,
    dueDate: row.dueDate ? row.dueDate.toISOString() : null,
    followUpStatus: row.followUpStatus,
  }));

  return { assessments: formattedAssessments, openFindings };
}

export interface SnapshotSourceQuestion {
  id: string;
  standardId: string;
  weight: number;
  text: string;
  evidenceGuidance: string | null;
  allowNa: boolean;
  allUnits: boolean;
  category: {
    code: string;
    name: string;
    sortOrder: number;
  };
  clause: {
    code: string;
    title: string;
  };
  options: Array<{
    label: string;
    score: number;
    sortOrder: number;
  }>;
  targets: Array<{
    orgUnitId: string;
  }>;
}

export interface PeriodSnapshotPlan {
  assessments: Array<{
    id: string;
    periodId: string;
    standardId: string;
    orgUnitId: string;
    status: "DRAFT";
    createdById: string;
  }>;
  questions: Array<{
    id: string;
    assessmentId: string;
    sourceQuestionId: string;
    categoryCode: string;
    categoryName: string;
    categoryOrder: number;
    clauseCode: string;
    clauseTitle: string;
    questionText: string;
    evidenceGuidance: string | null;
    weight: number;
    allowNa: boolean;
    sortOrder: number;
  }>;
  options: Array<{
    id: string;
    assessmentQuestionId: string;
    label: string;
    score: number;
    sortOrder: number;
  }>;
}

export function makeAssessmentSnapshotKey(
  standardId: string,
  orgUnitId: string
): string {
  return `${standardId}:${orgUnitId}`;
}

/**
 * Menyusun data snapshot assessment, pertanyaan, dan opsi dalam satu pass agar pembukaan
 * periode maupun snapshot susulan dapat dijalankan lewat createMany massal.
 */
export function buildPeriodSnapshotPlan(params: {
  periodId: string;
  adminId: string;
  standardIds: string[];
  auditableUnitIds: string[];
  liveQuestions: SnapshotSourceQuestion[];
  existingAssessmentKeys?: ReadonlySet<string>;
  generateId: () => string;
}): PeriodSnapshotPlan {
  const {
    periodId,
    adminId,
    standardIds,
    auditableUnitIds,
    liveQuestions,
    existingAssessmentKeys,
    generateId,
  } = params;

  const assessments: PeriodSnapshotPlan["assessments"] = [];
  const questions: PeriodSnapshotPlan["questions"] = [];
  const options: PeriodSnapshotPlan["options"] = [];

  for (const standardId of standardIds) {
    const stdQuestions = liveQuestions.filter((q) => q.standardId === standardId);

    for (const orgUnitId of auditableUnitIds) {
      if (
        existingAssessmentKeys?.has(
          makeAssessmentSnapshotKey(standardId, orgUnitId)
        )
      ) {
        continue;
      }

      const unitQuestions = stdQuestions.filter(
        (q) => q.allUnits || q.targets.some((t) => t.orgUnitId === orgUnitId)
      );

      if (unitQuestions.length === 0) {
        continue;
      }

      const assessmentId = generateId();
      assessments.push({
        id: assessmentId,
        periodId,
        standardId,
        orgUnitId,
        status: "DRAFT",
        createdById: adminId,
      });

      for (let idx = 0; idx < unitQuestions.length; idx += 1) {
        const q = unitQuestions[idx];
        if (!q) continue;

        const assessmentQuestionId = generateId();
        questions.push({
          id: assessmentQuestionId,
          assessmentId,
          sourceQuestionId: q.id,
          categoryCode: q.category.code,
          categoryName: q.category.name,
          categoryOrder: q.category.sortOrder,
          clauseCode: q.clause.code,
          clauseTitle: q.clause.title,
          questionText: q.text,
          evidenceGuidance: q.evidenceGuidance,
          weight: q.weight,
          allowNa: q.allowNa,
          sortOrder: idx + 1,
        });

        for (const opt of q.options) {
          options.push({
            id: generateId(),
            assessmentQuestionId,
            label: opt.label,
            score: opt.score,
            sortOrder: opt.sortOrder,
          });
        }
      }
    }
  }

  return { assessments, questions, options };
}

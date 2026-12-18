import { db } from "@/lib/db";
import {
  evaluateAssessmentAccess,
  type AssessmentAccessDecision,
  type SessionUser,
} from "@/lib/rbac";
import { resolveOrgUnitPathNames } from "@/modules/organization";
import { syncExpiredOpenPeriods } from "@/modules/periods";
import { calculateStandardScores } from "@/modules/scoring";
import { sortAssessmentQuestions } from "./clause-sort";
import { evaluateAuditeeQuestionCompletion } from "./completion";
import type {
  AssessmentStatusKey,
  FindingFollowUpStatusKey,
  FindingStatusKey,
  PeriodStatusKey,
  ReviewDecisionKey,
} from "@/lib/labels";

export interface SerializedOption {
  id: string;
  label: string;
  // PRD K8: null saat diakses Auditee agar nilai angka opsi tidak pernah bocor ke klien Auditee.
  score: number | null;
  sortOrder: number;
}

export interface SerializedEvidence {
  id: string;
  type: "FILE" | "LINK";
  originalName: string | null;
  mimeType: string | null;
  sizeBytes: number | null;
  url: string | null;
  description: string | null;
  isRejected: boolean;
  rejectionNote: string | null;
  createdAt: string;
}

export interface SerializedFinding {
  id: string;
  statusCode: FindingStatusKey;
  statusLabel: string;
  point: number;
  description: string | null;
  ncaDate: string | null;
  dueDate: string | null;
  reAuditDate: string | null;
  mitigationPlan: string | null;
  picName: string | null;
  followUpStatus: FindingFollowUpStatusKey;
}

export interface SerializedQuestion {
  id: string;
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
  options: SerializedOption[];
  answer: {
    id: string;
    selfOptionId: string | null;
    selfFindingStatusCode: FindingStatusKey | null;
    selfMitigationPlan: string | null;
    selfNcaDate: string | null;
    selfDueDate: string | null;
    validatedOptionId: string | null;
    currentCondition: string | null;
    isNa: boolean;
    naReason: string | null;
    naApproved: boolean | null;
    reviewDecision: ReviewDecisionKey | null;
    reviewNote: string | null;
    reviewedAt: string | null;
    evidences: SerializedEvidence[];
    finding: SerializedFinding | null;
  } | null;
}

export interface AssessmentDetailView {
  id: string;
  status: AssessmentStatusKey;
  period: {
    id: string;
    name: string;
    year: number;
    status: PeriodStatusKey;
  };
  standard: {
    id: string;
    code: string;
    name: string;
    version: string;
  };
  department: {
    id: string;
    type: "DIRECTORATE" | "DIVISION" | "DEPARTMENT";
    code: string;
    name: string;
    divisionName: string;
    directorateName: string;
  };
  leadAuditeeName: string | null;
  auditDate: string | null;
  auditTimeSlot: string | null;
  location: string | null;
  room: string | null;
  submittedAt: string | null;
  completedAt: string | null;
  auditors: Array<{ slot: "PRIMARY" | "SECONDARY"; id: string; name: string }>;
  access: AssessmentAccessDecision;
  questions: SerializedQuestion[];
  scoreSummary: {
    overallScore: number | null;
    source: "VALIDATED" | "SELF" | "MIXED";
    categories: Array<{
      categoryCode: string;
      categoryName: string;
      score: number | null;
      answeredCount: number;
      applicableCount: number;
      evidenceCompleteCount: number;
    }>;
  };
}

export async function getAssessmentDetailForUser(
  user: SessionUser,
  assessmentId: string
): Promise<AssessmentDetailView | null> {
  await syncExpiredOpenPeriods();

  const row = await db.assessment.findUnique({
    where: { id: assessmentId },
    include: {
      period: { select: { id: true, name: true, year: true, status: true } },
      standard: { select: { id: true, code: true, name: true, version: true } },
      orgUnit: {
        select: {
          id: true,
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
        orderBy: { slot: "asc" },
        include: { user: { select: { id: true, name: true } } },
      },
      questions: {
        orderBy: [{ categoryOrder: "asc" }, { sortOrder: "asc" }],
        include: {
          options: {
            orderBy: [{ sortOrder: "asc" }, { score: "asc" }],
          },
          answer: {
            include: {
              selfOption: { select: { id: true, score: true } },
              validatedOption: { select: { id: true, score: true } },
              evidences: { orderBy: { createdAt: "asc" } },
              finding: {
                include: {
                  statusConfig: {
                    select: { code: true, label: true, point: true },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!row) return null;

  const access = evaluateAssessmentAccess(user, {
    id: row.id,
    orgUnitId: row.orgUnitId,
    status: row.status,
    periodStatus: row.period.status,
    auditorUserIds: row.auditors.map((a) => a.userId),
  });

  if (!access.canView) {
    return null;
  }

  // Hitung skor lewat modul skoring murni (AGENTS.md 5.5)
  const scoreInputs = row.questions.map((q) => {
    const maxOpt = q.options.reduce((acc, o) => Math.max(acc, o.score), 0);
    const ans = q.answer;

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

  const calculated = calculateStandardScores(scoreInputs);
  const source: "VALIDATED" | "SELF" | "MIXED" =
    calculated.scoreSource === "NONE" ? "SELF" : calculated.scoreSource;

  const sortedQuestions = sortAssessmentQuestions(row.questions);

  const evidenceCountByCategory = new Map<string, number>();
  for (const q of sortedQuestions) {
    const validEvidences =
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
      activeEvidenceCount: validEvidences,
    });
    if (comp.complete) {
      evidenceCountByCategory.set(
        q.categoryCode,
        (evidenceCountByCategory.get(q.categoryCode) ?? 0) + 1
      );
    }
  }

  const { directorateName, divisionName } = resolveOrgUnitPathNames(row.orgUnit);

  return {
    id: row.id,
    status: row.status,
    period: row.period,
    standard: row.standard,
    department: {
      id: row.orgUnit.id,
      type: row.orgUnit.type,
      code: row.orgUnit.code,
      name: row.orgUnit.name,
      divisionName,
      directorateName,
    },
    leadAuditeeName: row.leadAuditeeName,
    auditDate: row.auditDate ? row.auditDate.toISOString() : null,
    auditTimeSlot: row.auditTimeSlot,
    location: row.location,
    room: row.room,
    submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    auditors: row.auditors.map((a) => ({
      slot: a.slot,
      id: a.user.id,
      name: a.user.name,
    })),
    access,
    questions: sortedQuestions.map((q) => ({
      id: q.id,
      categoryCode: q.categoryCode,
      categoryName: q.categoryName,
      categoryOrder: q.categoryOrder,
      clauseCode: q.clauseCode,
      clauseTitle: q.clauseTitle,
      questionText: q.questionText,
      evidenceGuidance: q.evidenceGuidance,
      weight: q.weight,
      allowNa: q.allowNa,
      sortOrder: q.sortOrder,
      options: q.options.map((opt) => ({
        id: opt.id,
        label: opt.label,
        // PRD K8: Jangan kirim nilai angka opsi ke klien Auditee.
        score: access.canSeeOptionScores ? opt.score : null,
        sortOrder: opt.sortOrder,
      })),
      answer: q.answer
        ? {
            id: q.answer.id,
            selfOptionId: q.answer.selfOptionId,
            selfFindingStatusCode: q.answer.selfFindingStatusCode ?? null,
            selfMitigationPlan: q.answer.selfMitigationPlan ?? null,
            selfNcaDate: q.answer.selfNcaDate
              ? q.answer.selfNcaDate.toISOString().slice(0, 10)
              : null,
            selfDueDate: q.answer.selfDueDate
              ? q.answer.selfDueDate.toISOString().slice(0, 10)
              : null,
            validatedOptionId: q.answer.validatedOptionId,
            currentCondition: q.answer.currentCondition,
            isNa: q.answer.isNa,
            naReason: q.answer.naReason,
            naApproved: q.answer.naApproved,
            reviewDecision: q.answer.reviewDecision,
            reviewNote: q.answer.reviewNote,
            reviewedAt: q.answer.reviewedAt
              ? q.answer.reviewedAt.toISOString()
              : null,
            evidences: q.answer.evidences.map((ev) => ({
              id: ev.id,
              type: ev.type,
              originalName: ev.originalName,
              mimeType: ev.mimeType,
              sizeBytes: ev.sizeBytes,
              url: access.canDownloadEvidence ? ev.url : null,
              description: ev.description,
              isRejected: ev.isRejected,
              rejectionNote: ev.rejectionNote,
              createdAt: ev.createdAt.toISOString(),
            })),
            finding: q.answer.finding
              ? {
                  id: q.answer.finding.id,
                  statusCode: q.answer.finding.statusConfig.code,
                  statusLabel: q.answer.finding.statusConfig.label,
                  point: q.answer.finding.pointSnapshot,
                  description: q.answer.finding.description,
                  ncaDate: q.answer.finding.ncaDate
                    ? q.answer.finding.ncaDate.toISOString().slice(0, 10)
                    : null,
                  dueDate: q.answer.finding.dueDate
                    ? q.answer.finding.dueDate.toISOString().slice(0, 10)
                    : null,
                  reAuditDate: q.answer.finding.reAuditDate
                    ? q.answer.finding.reAuditDate.toISOString().slice(0, 10)
                    : null,
                  mitigationPlan: q.answer.finding.mitigationPlan,
                  picName: q.answer.finding.picName,
                  followUpStatus: q.answer.finding.followUpStatus,
                }
              : null,
          }
        : null,
    })),
    scoreSummary: {
      overallScore: calculated.overallScore,
      source,
      categories: calculated.categories.map((cat) => ({
        categoryCode: cat.categoryCode,
        categoryName: cat.categoryName,
        score: cat.score,
        answeredCount: cat.answeredCount,
        applicableCount: cat.totalQuestions - cat.excludedNaCount,
        evidenceCompleteCount: evidenceCountByCategory.get(cat.categoryCode) ?? 0,
      })),
    },
  };
}

export async function listAuditorReviewQueue(user: SessionUser) {
  await syncExpiredOpenPeriods();

  const where = user.isAdmin
    ? {
        status: {
          in: ["SUBMITTED", "IN_REVIEW", "NEEDS_REVISION", "COMPLETED"] as AssessmentStatusKey[],
        },
      }
    : {
        auditors: { some: { userId: user.id } },
        // PRD K9: Jangan pernah tampilkan unit kerja tempat user menjadi auditee (atau unit turunannya) di antrean tinjauan.
        ...(user.blockedAuditUnitIds.length > 0
          ? { orgUnitId: { notIn: user.blockedAuditUnitIds } }
          : {}),
      };

  const rows = await db.assessment.findMany({
    where,
    orderBy: [{ auditDate: "asc" }, { submittedAt: "asc" }, { createdAt: "desc" }],
    include: {
      period: { select: { id: true, name: true, status: true } },
      standard: { select: { id: true, code: true, name: true } },
      orgUnit: { select: { id: true, type: true, code: true, name: true } },
      questions: {
        select: {
          id: true,
          answer: { select: { reviewDecision: true } },
        },
      },
    },
  });

  return rows.map((row) => {
    const totalQuestions = row.questions.length;
    const reviewedCount = row.questions.filter(
      (q) => q.answer?.reviewDecision !== null && q.answer?.reviewDecision !== undefined
    ).length;
    return {
      id: row.id,
      status: row.status,
      periodName: row.period.name,
      periodStatus: row.period.status,
      standardCode: row.standard.code,
      departmentCode: row.orgUnit.code,
      departmentName: row.orgUnit.name,
      auditDate: row.auditDate ? row.auditDate.toISOString() : null,
      auditTimeSlot: row.auditTimeSlot,
      totalQuestions,
      reviewedCount,
      pendingReviewCount: Math.max(0, totalQuestions - reviewedCount),
    };
  });
}

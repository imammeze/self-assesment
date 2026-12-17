import { db } from "@/lib/db";
import {
  canAccessMonitoringDashboard,
  canUserBeAuditorForUnit,
  expandDescendantUnitIds,
  type SessionUser,
} from "@/lib/rbac";
import { syncExpiredOpenPeriods } from "./sync";

function queryRawPeriods() {
  return db.period.findMany({
    orderBy: [{ year: "desc" }, { startDate: "desc" }],
    include: {
      standards: {
        include: {
          standard: { select: { id: true, code: true, name: true } },
        },
      },
      assessments: {
        orderBy: [
          { standard: { code: "asc" } },
          { orgUnit: { code: "asc" } },
        ],
        include: {
          standard: { select: { id: true, code: true, name: true } },
          orgUnit: {
            select: {
              id: true,
              type: true,
              code: true,
              name: true,
              parent: {
                select: {
                  code: true,
                  name: true,
                  parent: { select: { code: true, name: true } },
                },
              },
            },
          },
          auditors: {
            orderBy: { slot: "asc" },
            include: {
              user: { select: { id: true, name: true, email: true } },
            },
          },
          _count: { select: { questions: true } },
        },
      },
    },
  });
}

export async function listPeriodsForAdmin(user: SessionUser) {
  if (!user.isAdmin) {
    throw new Error("Akses ditolak.");
  }

  await syncExpiredOpenPeriods();

  const [rawPeriods, standards, rawAuditors, allUnits] = await Promise.all([
    queryRawPeriods(),
    db.isoStandard.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true, version: true },
    }),
    db.user.findMany({
      where: { isActive: true, competencies: { some: {} } },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        email: true,
        orgUnits: { select: { orgUnitId: true } },
        competencies: { select: { standardId: true } },
      },
    }),
    db.orgUnit.findMany({
      select: { id: true, parentId: true },
    }),
  ]);

  const assessmentIds = rawPeriods.flatMap((p) =>
    p.assessments.map((a) => a.id)
  );
  const usageByAssessment = await loadAssessmentUsageCounts(assessmentIds);

  const periods = rawPeriods.map((period) => ({
    ...period,
    assessments: period.assessments.map((asm) => {
      const usage = usageByAssessment.get(asm.id) ?? {
        answersCount: 0,
        evidencesCount: 0,
        findingsCount: 0,
      };
      return {
        ...asm,
        usage,
      };
    }),
  }));

  const auditors = rawAuditors.map((aud) => ({
    id: aud.id,
    name: aud.name,
    email: aud.email,
    blockedOrgUnitIds: expandDescendantUnitIds(
      aud.orgUnits.map((u) => u.orgUnitId),
      allUnits
    ),
    competencies: aud.competencies,
  }));

  return { periods, standards, auditors };
}

export async function listPeriodsForAuditorMonitoring(user: SessionUser) {
  if (!canAccessMonitoringDashboard(user)) {
    throw new Error("Akses ditolak.");
  }

  await syncExpiredOpenPeriods();

  const rawPeriods = await queryRawPeriods();
  const isAuditorOnly = user.activeRole === "AUDITOR";

  return rawPeriods.map((period) => ({
    ...period,
    assessments: period.assessments.map((asm) => {
      const isAssignedToMe = asm.auditors.some((a) => a.user.id === user.id);
      const isAllowedBySelfAuditRule = canUserBeAuditorForUnit(
        user.blockedAuditUnitIds,
        asm.orgUnitId
      );
      const isAuditeeOfUnit = user.orgUnitIds.includes(asm.orgUnitId);
      const canOpenForValidation = !isAuditorOnly
        ? true
        : isAssignedToMe && isAllowedBySelfAuditRule;
      const canViewReadOnly = !isAuditorOnly
        ? true
        : isAuditeeOfUnit || isAllowedBySelfAuditRule;
      return {
        ...asm,
        isAssignedToMe,
        canOpenForValidation,
        canViewReadOnly,
      };
    }),
  }));
}

export async function loadAssessmentUsageCounts(assessmentIds: string[]) {
  const usageByAssessment = new Map<
    string,
    { answersCount: number; evidencesCount: number; findingsCount: number }
  >();
  if (assessmentIds.length === 0) return usageByAssessment;

  const answers = await db.answer.findMany({
    where: { assessmentQuestion: { assessmentId: { in: assessmentIds } } },
    select: {
      assessmentQuestion: { select: { assessmentId: true } },
      finding: { select: { id: true } },
      _count: { select: { evidences: true } },
    },
  });

  for (const ans of answers) {
    const asmId = ans.assessmentQuestion.assessmentId;
    const entry = usageByAssessment.get(asmId) ?? {
      answersCount: 0,
      evidencesCount: 0,
      findingsCount: 0,
    };
    entry.answersCount += 1;
    entry.evidencesCount += ans._count.evidences;
    if (ans.finding) entry.findingsCount += 1;
    usageByAssessment.set(asmId, entry);
  }

  return usageByAssessment;
}

import { db } from "@/lib/db";
import {
  evaluateAssessmentAccess,
  type SessionUser,
} from "@/lib/rbac";
import { syncExpiredOpenPeriods } from "@/modules/periods";
import type {
  FindingFollowUpStatusKey,
  FindingStatusKey,
} from "@/lib/labels";

export interface FindingsFilter {
  statusCode?: FindingStatusKey;
  followUpStatus?: FindingFollowUpStatusKey;
  overdueOnly?: boolean;
  standardId?: string;
  page?: number;
  pageSize?: number;
}

export async function listFindingsForUser(
  user: SessionUser,
  filter: FindingsFilter
) {
  await syncExpiredOpenPeriods();

  const page = Math.max(1, filter.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, filter.pageSize ?? 25));
  const todayUtc = new Date();
  todayUtc.setUTCHours(0, 0, 0, 0);

  // AGENTS.md 5.4: Penyaringan hak akses dilakukan langsung di query basis data.
  const scopeFilter = user.isAdmin
    ? {}
    : {
        answer: {
          assessmentQuestion: {
            assessment: {
              OR: [
                ...(user.orgUnitIds.length > 0
                  ? [{ orgUnitId: { in: user.orgUnitIds } }]
                  : []),
                {
                  auditors: { some: { userId: user.id } },
                  ...(user.blockedAuditUnitIds.length > 0
                    ? { orgUnitId: { notIn: user.blockedAuditUnitIds } }
                    : {}),
                },
              ],
            },
          },
        },
      };

  const where = {
    ...scopeFilter,
    ...(filter.statusCode ? { statusConfig: { code: filter.statusCode } } : {}),
    ...(filter.followUpStatus ? { followUpStatus: filter.followUpStatus } : {}),
    ...(filter.overdueOnly
      ? {
          followUpStatus: { not: "CLOSED" as const },
          dueDate: { lt: todayUtc },
        }
      : {}),
    ...(filter.standardId
      ? {
          answer: {
            assessmentQuestion: {
              assessment: { standardId: filter.standardId },
            },
          },
        }
      : {}),
  };

  const [rows, total, standards] = await Promise.all([
    db.finding.findMany({
      where,
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        statusConfig: true,
        evidences: { orderBy: { createdAt: "asc" } },
        progressLogs: { orderBy: { createdAt: "desc" } },
        answer: {
          include: {
            assessmentQuestion: {
              include: {
                assessment: {
                  include: {
                    period: { select: { id: true, name: true, status: true } },
                    standard: { select: { id: true, code: true, name: true } },
                    orgUnit: { select: { id: true, code: true, name: true } },
                    auditors: { select: { userId: true } },
                  },
                },
              },
            },
          },
        },
      },
    }),
    db.finding.count({ where }),
    db.isoStandard.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
  ]);

  const items = rows.map((row) => {
    const q = row.answer.assessmentQuestion;
    const asm = q.assessment;
    const access = evaluateAssessmentAccess(user, {
      id: asm.id,
      orgUnitId: asm.orgUnitId,
      status: asm.status,
      periodStatus: asm.period.status,
      auditorUserIds: asm.auditors.map((a) => a.userId),
    });

    const isOverdue = Boolean(
      row.dueDate &&
        row.followUpStatus !== "CLOSED" &&
        row.dueDate.getTime() < todayUtc.getTime()
    );

    return {
      id: row.id,
      assessmentId: asm.id,
      periodName: asm.period.name,
      standardCode: asm.standard.code,
      departmentCode: asm.orgUnit.code,
      departmentName: asm.orgUnit.name,
      clauseCode: q.clauseCode,
      questionText: q.questionText,
      statusCode: row.statusConfig.code,
      statusLabel: row.statusConfig.label,
      point: row.pointSnapshot,
      description: row.description,
      ncaDate: row.ncaDate ? row.ncaDate.toISOString() : null,
      dueDate: row.dueDate ? row.dueDate.toISOString() : null,
      reAuditDate: row.reAuditDate ? row.reAuditDate.toISOString() : null,
      mitigationPlan: row.mitigationPlan,
      picName: row.picName,
      followUpStatus: row.followUpStatus,
      isOverdue,
      canUpdateMitigation:
        access.canUpdateMitigationAsAuditee && row.followUpStatus !== "CLOSED",
      canVerify:
        access.canManageFindingsAsAuditor &&
        row.followUpStatus === "WAITING_VERIFICATION",
      evidences: row.evidences.map((ev) => ({
        id: ev.id,
        type: ev.type,
        originalName: ev.originalName,
        sizeBytes: ev.sizeBytes,
        url: ev.url,
        description: ev.description,
      })),
      progressLogs: row.progressLogs.map((log) => ({
        id: log.id,
        note: log.note,
        createdAt: log.createdAt.toISOString(),
      })),
    };
  });

  return { items, total, page, pageSize, standards };
}

import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/rbac";
import { buildQuestionFilterWhere, type QuestionFilter } from "./filter";

export type { QuestionFilter };

export async function listQuestionsForAdmin(
  user: SessionUser,
  filter: QuestionFilter
) {
  if (!user.isAdmin) {
    throw new Error("Akses ditolak.");
  }

  const page = Math.max(1, filter.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, filter.pageSize ?? 25));
  const where = buildQuestionFilterWhere(filter);

  const [
    items,
    total,
    unusedFilteredCount,
    standards,
    categories,
    clauses,
    orgUnits,
  ] = await Promise.all([
    db.question.findMany({
      where,
      orderBy: [
        { standard: { code: "asc" } },
        { category: { sortOrder: "asc" } },
        { clause: { sortOrder: "asc" } },
        { sortOrder: "asc" },
        { createdAt: "asc" },
      ],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        standard: { select: { id: true, code: true, name: true } },
        category: { select: { id: true, code: true, name: true } },
        clause: { select: { id: true, code: true, title: true } },
        options: {
          where: { status: "ACTIVE" },
          orderBy: [{ sortOrder: "asc" }, { score: "asc" }],
        },
        targets: {
          select: {
            orgUnit: { select: { id: true, type: true, code: true, name: true } },
          },
        },
        _count: { select: { snapshots: true } },
      },
    }),
    db.question.count({ where }),
    db.question.count({
      where: {
        AND: [where, { snapshots: { none: {} } }],
      },
    }),
    db.isoStandard.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
    db.category.findMany({
      where: { status: "ACTIVE" },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
      select: { id: true, standardId: true, code: true, name: true },
    }),
    db.clause.findMany({
      where: { status: "ACTIVE" },
      orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
      select: {
        id: true,
        standardId: true,
        categoryId: true,
        code: true,
        title: true,
      },
    }),
    db.orgUnit.findMany({
      where: { isActive: true, isAuditable: true },
      orderBy: [{ type: "asc" }, { code: "asc" }],
      select: { id: true, type: true, code: true, name: true },
    }),
  ]);

  return {
    items,
    total,
    unusedFilteredCount,
    page,
    pageSize,
    standards,
    categories,
    clauses,
    orgUnits,
  };
}

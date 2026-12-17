import { db } from "@/lib/db";
import { ORG_UNIT_TYPE_LABELS } from "@/lib/labels";
import type { SessionUser } from "@/lib/rbac";
import type { QuestionTemplateContext } from "./excel-template";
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

export async function getQuestionImportTemplateContext(
  user: SessionUser,
  standardId?: string
): Promise<QuestionTemplateContext> {
  if (!user.isAdmin) {
    throw new Error("Akses ditolak.");
  }

  const standard = standardId
    ? await db.isoStandard.findUnique({
        where: { id: standardId },
        select: { id: true, code: true, name: true, version: true },
      })
    : null;

  const standardScope = standard
    ? { standardId: standard.id }
    : { standard: { isActive: true } };

  const [categories, clauses, orgUnits] = await Promise.all([
    db.category.findMany({
      where: { status: "ACTIVE", ...standardScope },
      orderBy: [
        { standard: { code: "asc" } },
        { sortOrder: "asc" },
        { code: "asc" },
      ],
      select: {
        code: true,
        name: true,
        standard: { select: { code: true } },
      },
    }),
    db.clause.findMany({
      where: { status: "ACTIVE", ...standardScope },
      orderBy: [
        { standard: { code: "asc" } },
        { category: { sortOrder: "asc" } },
        { sortOrder: "asc" },
        { code: "asc" },
      ],
      select: {
        code: true,
        title: true,
        standard: { select: { code: true } },
        category: { select: { name: true } },
      },
    }),
    db.orgUnit.findMany({
      where: { isActive: true, isAuditable: true },
      orderBy: [{ type: "asc" }, { code: "asc" }],
      select: {
        type: true,
        code: true,
        name: true,
        parent: { select: { code: true } },
      },
    }),
  ]);

  return {
    standard: standard
      ? {
          code: standard.code,
          name: standard.name,
          version: standard.version,
        }
      : null,
    categories: categories.map((c) => ({
      standardCode: c.standard.code,
      code: c.code,
      name: c.name,
    })),
    clauses: clauses.map((cl) => ({
      standardCode: cl.standard.code,
      categoryName: cl.category.name,
      code: cl.code,
      title: cl.title,
    })),
    orgUnits: orgUnits.map((u) => ({
      typeLabel: ORG_UNIT_TYPE_LABELS[u.type],
      code: u.code,
      name: u.name,
      parentCode: u.parent?.code ?? null,
    })),
  };
}

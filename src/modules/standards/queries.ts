import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/rbac";

export async function listStandardsStructureOnly(user: SessionUser) {
  if (!user.isAdmin) {
    throw new Error("Akses ditolak.");
  }

  return db.isoStandard.findMany({
    orderBy: [{ isActive: "desc" }, { code: "asc" }],
    include: {
      categories: {
        orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
        include: {
          _count: { select: { questions: true, clauses: true } },
          clauses: {
            orderBy: [{ sortOrder: "asc" }, { code: "asc" }],
            include: {
              parent: { select: { id: true, code: true } },
              _count: { select: { questions: true, children: true } },
            },
          },
        },
      },
      _count: {
        select: {
          questions: true,
          assessments: true,
          categories: true,
          clauses: true,
          periodStandards: true,
        },
      },
    },
  });
}

export async function listFindingCriteriaForAdmin(user: SessionUser) {
  if (!user.isAdmin) {
    throw new Error("Akses ditolak.");
  }

  return db.findingStatusConfig.findMany({
    orderBy: { sortOrder: "asc" },
  });
}

export async function listAppSettingsForAdmin(user: SessionUser) {
  if (!user.isAdmin) {
    throw new Error("Akses ditolak.");
  }

  return db.appSetting.findMany({
    orderBy: { key: "asc" },
  });
}

export async function listActiveStandards() {
  return db.isoStandard.findMany({
    where: { isActive: true },
    orderBy: { code: "asc" },
    select: {
      id: true,
      code: true,
      name: true,
      version: true,
    },
  });
}

export async function listFindingStatusConfigs() {
  return db.findingStatusConfig.findMany({
    orderBy: { sortOrder: "asc" },
  });
}

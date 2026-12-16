import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/rbac";

export async function listUsersForAdmin(
  user: SessionUser,
  filter: { q?: string; page?: number; pageSize?: number }
) {
  if (!user.isAdmin) {
    throw new Error("Akses ditolak.");
  }

  const page = Math.max(1, filter.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, filter.pageSize ?? 25));
  const search = filter.q?.trim();

  const where = search
    ? {
        OR: [
          { name: { contains: search, mode: "insensitive" as const } },
          { email: { contains: search, mode: "insensitive" as const } },
        ],
      }
    : {};

  const [items, total, orgUnits, standards] = await Promise.all([
    db.user.findMany({
      where,
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        name: true,
        email: true,
        isAdmin: true,
        isActive: true,
        mustChangePassword: true,
        createdAt: true,
        orgUnits: {
          select: {
            orgUnit: { select: { id: true, type: true, code: true, name: true } },
          },
        },
        competencies: {
          select: {
            standard: { select: { id: true, code: true, name: true } },
          },
        },
      },
    }),
    db.user.count({ where }),
    db.orgUnit.findMany({
      where: { isActive: true, isAuditable: true },
      orderBy: [{ type: "asc" }, { code: "asc" }],
      select: { id: true, type: true, code: true, name: true },
    }),
    db.isoStandard.findMany({
      where: { isActive: true },
      orderBy: { code: "asc" },
      select: { id: true, code: true, name: true },
    }),
  ]);

  return { items, total, page, pageSize, orgUnits, standards };
}

export async function listEligibleAuditors() {
  return db.user.findMany({
    where: {
      isActive: true,
      competencies: { some: {} },
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      orgUnits: { select: { orgUnitId: true } },
      competencies: {
        select: { standardId: true, standard: { select: { code: true } } },
      },
    },
  });
}

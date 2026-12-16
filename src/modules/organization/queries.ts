import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/rbac";
import {
  buildOrgUnitHierarchyRows,
  type OrgUnitHierarchyRow,
} from "./hierarchy";

export async function listOrganizationHierarchy(
  user: SessionUser
): Promise<OrgUnitHierarchyRow[]> {
  if (!user.isAdmin) {
    throw new Error("Akses ditolak.");
  }

  const units = await db.orgUnit.findMany({
    select: {
      id: true,
      parentId: true,
      type: true,
      code: true,
      name: true,
      isAuditable: true,
      isActive: true,
      _count: {
        select: {
          auditees: true,
          assessments: true,
          children: true,
          questionTargets: true,
        },
      },
    },
  });

  return buildOrgUnitHierarchyRows(units);
}

export async function listAuditableOrgUnits() {
  return db.orgUnit.findMany({
    where: { isActive: true, isAuditable: true },
    orderBy: [{ type: "asc" }, { code: "asc" }],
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
  });
}

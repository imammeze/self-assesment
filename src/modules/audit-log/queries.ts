import { db } from "@/lib/db";
import type { SessionUser } from "@/lib/rbac";

export interface AuditLogQueryFilter {
  page?: number;
  pageSize?: number;
  entityType?: string;
  action?: string;
  q?: string;
}

export async function listAuditLogs(
  user: SessionUser,
  filter: AuditLogQueryFilter
) {
  if (!user.isAdmin) {
    throw new Error("Akses ditolak: hanya Admin yang dapat melihat audit log.");
  }

  const page = Math.max(1, filter.page ?? 1);
  const pageSize = Math.min(100, Math.max(10, filter.pageSize ?? 25));
  const search = filter.q?.trim();

  const where = {
    ...(filter.entityType ? { entityType: filter.entityType } : {}),
    ...(filter.action ? { action: filter.action } : {}),
    ...(search
      ? {
          OR: [
            { summary: { contains: search, mode: "insensitive" as const } },
            { actorEmail: { contains: search, mode: "insensitive" as const } },
            { action: { contains: search, mode: "insensitive" as const } },
            { entityId: { contains: search, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };

  const [items, total, distinctEntityTypes] = await Promise.all([
    db.auditLog.findMany({
      where,
      include: {
        actor: {
          select: { id: true, name: true, email: true },
        },
      },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      distinct: ["entityType"],
      select: { entityType: true },
      orderBy: { entityType: "asc" },
    }),
  ]);

  return {
    items,
    total,
    page,
    pageSize,
    entityTypes: distinctEntityTypes.map((row) => row.entityType),
  };
}

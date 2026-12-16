import type { Prisma } from "@prisma/client";

export type PrismaTx = Prisma.TransactionClient;

export interface AuditLogInput {
  actorId: string | null;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  metadata?: Record<string, unknown>;
}

// PRD 6.10 & AGENTS.md 5.4: Audit log ditulis dalam transaksi yang sama dengan mutasi utama.
export async function recordAuditLog(
  tx: PrismaTx,
  input: AuditLogInput
): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorId: input.actorId,
      actorEmail: input.actorEmail ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      summary: input.summary,
      metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
    },
  });
}

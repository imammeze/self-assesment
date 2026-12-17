import { db } from "@/lib/db";
import { recordAuditLog } from "@/modules/audit-log";
import { getWibTodayCutoffUtcDate, toDateStringUtc } from "./lifecycle";

// Menutup periode OPEN secara otomatis bila autoCloseOnEndDate aktif dan tanggal WIB sudah melewati endDate.
export async function syncExpiredOpenPeriods(periodId?: string): Promise<number> {
  const now = new Date();
  const todayWibCutoff = getWibTodayCutoffUtcDate(now);

  const expired = await db.period.findMany({
    where: {
      status: "OPEN",
      autoCloseOnEndDate: true,
      endDate: { lt: todayWibCutoff },
      ...(periodId ? { id: periodId } : {}),
    },
    select: { id: true, name: true, endDate: true },
  });

  if (expired.length === 0) {
    return 0;
  }

  let closedCount = 0;

  await db.$transaction(async (tx) => {
    for (const period of expired) {
      const res = await tx.period.updateMany({
        where: {
          id: period.id,
          status: "OPEN",
          autoCloseOnEndDate: true,
          endDate: { lt: todayWibCutoff },
        },
        data: {
          status: "CLOSED",
          closedAt: now,
        },
      });

      if (res.count > 0) {
        closedCount += res.count;
        const endDateStr = toDateStringUtc(period.endDate);
        await recordAuditLog(tx, {
          actorId: null,
          actorEmail: "system",
          action: "PERIOD_AUTO_CLOSED",
          entityType: "Period",
          entityId: period.id,
          summary: `Menutup periode '${period.name}' secara otomatis setelah melewati tanggal selesai (${endDateStr})`,
          metadata: {
            endDate: endDateStr,
            closedAt: now.toISOString(),
          },
        });
      }
    }
  });

  return closedCount;
}

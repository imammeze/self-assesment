import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { canAccessMonitoringDashboard, getCurrentUser } from "@/lib/rbac";
import { getAdminLiveChartsData } from "@/modules/reports";

const querySchema = z.object({
  periodId: z.string().trim().min(1).max(64).optional(),
  standardId: z.string().trim().min(1).max(64).optional(),
});

export async function GET(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sesi Anda sudah berakhir." },
      { status: 401 }
    );
  }
  if (!canAccessMonitoringDashboard(user)) {
    return NextResponse.json(
      { error: "Hanya Admin atau Auditor yang dapat mengakses grafik dashboard ini." },
      { status: 403 }
    );
  }

  const parsed = querySchema.safeParse({
    periodId: request.nextUrl.searchParams.get("periodId") || undefined,
    standardId: request.nextUrl.searchParams.get("standardId") || undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Parameter filter tidak valid." },
      { status: 400 }
    );
  }

  const payload = await getAdminLiveChartsData(user, {
    periodId: parsed.data.periodId,
    standardId: parsed.data.standardId,
  });

  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}

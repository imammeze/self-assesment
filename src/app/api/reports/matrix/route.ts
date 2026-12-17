import { NextResponse, type NextRequest } from "next/server";
import { requireMonitoringApi } from "@/lib/rbac";
import {
  buildMatrixExcelBuffer,
  getAdminDashboardData,
} from "@/modules/reports";

export async function GET(request: NextRequest) {
  const user = await requireMonitoringApi();
  if (!user) {
    return NextResponse.json(
      { error: "Hanya Admin atau Auditor yang dapat mengekspor matriks kepatuhan." },
      { status: 403 }
    );
  }

  const periodId = request.nextUrl.searchParams.get("periodId") ?? undefined;
  const standardId = request.nextUrl.searchParams.get("standardId") ?? undefined;

  const data = await getAdminDashboardData(user, { periodId, standardId });
  const buffer = await buildMatrixExcelBuffer(data);
  const safeFile = `Matriks_${data.selectedStandardCode ?? "ISO"}_${data.selectedPeriodName ?? "Periode"}.xlsx`.replace(
    /[^a-zA-Z0-9._-]/g,
    "_"
  );

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${safeFile}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

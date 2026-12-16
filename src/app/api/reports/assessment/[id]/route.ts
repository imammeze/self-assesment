import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/rbac";
import { getAssessmentDetailForUser } from "@/modules/assessments";
import { buildAssessmentExcelBuffer } from "@/modules/reports";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Autentikasi diperlukan." }, { status: 401 });
  }

  const { id } = await context.params;
  const detail = await getAssessmentDetailForUser(user, id);
  if (!detail) {
    return NextResponse.json(
      { error: "Assessment tidak ditemukan atau di luar lingkup akses Anda." },
      { status: 403 }
    );
  }

  const buffer = await buildAssessmentExcelBuffer(detail);
  const safeFile = `Self-Assesment_${detail.standard.code}_${detail.department.code}.xlsx`.replace(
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

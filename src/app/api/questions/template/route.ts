import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/rbac";
import {
  buildQuestionImportTemplateBuffer,
  getQuestionImportTemplateContext,
} from "@/modules/questions";

export async function GET(request: NextRequest) {
  const admin = await requireAdminApi();
  if (!admin) {
    return NextResponse.json(
      { error: "Hanya Admin yang dapat mengunduh template pertanyaan." },
      { status: 403 }
    );
  }

  const standardId = request.nextUrl.searchParams.get("standardId") || undefined;
  const ctx = await getQuestionImportTemplateContext(admin, standardId);
  const buffer = await buildQuestionImportTemplateBuffer(ctx);

  const rawName = ctx.standard
    ? `Template_Pertanyaan_${ctx.standard.code}.xlsx`
    : "Template_Pertanyaan_ISO.xlsx";
  const safeFile = rawName.replace(/[^a-zA-Z0-9._-]/g, "_");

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

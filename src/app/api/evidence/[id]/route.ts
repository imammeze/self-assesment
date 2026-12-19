import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { sanitizeDisplayFilename } from "@/lib/format";
import { evaluateAssessmentAccess, getCurrentUser } from "@/lib/rbac";
import { getStorageDriver } from "@/lib/storage";
import { isPreviewableMime } from "@/modules/evidence";

// AGENTS.md 5.4: Berkas evidence selalu disajikan lewat endpoint privat dengan pemeriksaan hak akses.
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Autentikasi diperlukan." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!id || id.length > 64) {
    return NextResponse.json({ error: "ID evidence tidak valid." }, { status: 400 });
  }

  const evidence = await db.evidence.findUnique({
    where: { id },
    include: {
      answer: {
        include: {
          assessmentQuestion: {
            include: {
              assessment: {
                select: {
                  id: true,
                  orgUnitId: true,
                  status: true,
                  period: { select: { status: true } },
                  auditors: { select: { userId: true } },
                },
              },
            },
          },
        },
      },
      finding: {
        include: {
          answer: {
            include: {
              assessmentQuestion: {
                include: {
                  assessment: {
                    select: {
                      id: true,
                      orgUnitId: true,
                      status: true,
                      period: { select: { status: true } },
                      auditors: { select: { userId: true } },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!evidence || evidence.type !== "FILE" || !evidence.storageKey) {
    return NextResponse.json(
      { error: "Berkas evidence tidak ditemukan." },
      { status: 404 }
    );
  }

  const asm =
    evidence.answer?.assessmentQuestion.assessment ??
    evidence.finding?.answer.assessmentQuestion.assessment;

  if (!asm) {
    return NextResponse.json({ error: "Assessment tidak ditemukan." }, { status: 404 });
  }

  const access = evaluateAssessmentAccess(user, {
    id: asm.id,
    orgUnitId: asm.orgUnitId,
    status: asm.status,
    periodStatus: asm.period.status,
    auditorUserIds: asm.auditors.map((a) => a.userId),
  });

  if (!access.canDownloadEvidence) {
    return NextResponse.json(
      {
        error:
          "Anda tidak memiliki izin mengunduh berkas evidence untuk unit di luar penugasan Anda.",
      },
      { status: 403 }
    );
  }

  try {
    const driver = getStorageDriver();
    const filename = sanitizeDisplayFilename(evidence.originalName ?? "evidence");
    const wantInline =
      request.nextUrl.searchParams.get("preview") === "1" &&
      isPreviewableMime(evidence.mimeType);
    const contentType = evidence.mimeType ?? "application/octet-stream";
    const contentDisposition = `${wantInline ? "inline" : "attachment"}; filename="${filename}"`;

    if (driver.createPresignedGetUrl) {
      const objectExists = await driver.exists(evidence.storageKey);
      if (!objectExists) {
        return NextResponse.json(
          { error: "Berkas tidak dapat dibaca dari penyimpanan." },
          { status: 404 }
        );
      }
      const signedUrl = await driver.createPresignedGetUrl({
        key: evidence.storageKey,
        responseContentType: contentType,
        responseContentDisposition: contentDisposition,
        expiresInSeconds: 60,
      });
      return NextResponse.redirect(signedUrl, {
        status: 302,
        headers: {
          "Cache-Control": "private, no-store",
        },
      });
    }

    const fileBuffer = await driver.getObject(evidence.storageKey);

    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(fileBuffer.length),
        "Content-Disposition": contentDisposition,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Berkas tidak dapat dibaca dari penyimpanan." },
      { status: 404 }
    );
  }
}

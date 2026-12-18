import ExcelJS from "exceljs";
import {
  ASSESSMENT_STATUS_LABELS,
  FINDING_FOLLOW_UP_LABELS,
  SCORE_SOURCE_LABELS,
} from "@/lib/labels";
import { formatDateWib, formatScore } from "@/lib/format";
import type { AssessmentDetailView } from "@/modules/assessments";
import type { AdminDashboardData } from "./queries";

export async function buildAssessmentExcelBuffer(
  detail: AssessmentDetailView
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Self Assesment";
  wb.created = new Date();

  const sheetTitle = `${detail.department.code} ${detail.standard.code}`.slice(0, 31);
  const ws = wb.addWorksheet(sheetTitle);

  // Blok kepala dokumen (mengikuti Excel lama dan DESIGN.md 2.1)
  ws.addRow(["SELF ASSESMENT - LAPORAN DEPARTEMEN"]);
  ws.addRow(["Periode", detail.period.name, "Standar", `${detail.standard.code} (${detail.standard.version})`]);
  ws.addRow(["Direktorat", detail.department.directorateName, "Divisi", detail.department.divisionName]);
  ws.addRow(["Departemen", `${detail.department.code} - ${detail.department.name}`, "Status", ASSESSMENT_STATUS_LABELS[detail.status]]);
  ws.addRow([
    "Auditor",
    detail.auditors.map((a) => a.name).join(", ") || "-",
    "Jadwal Audit",
    detail.auditDate ? formatDateWib(detail.auditDate) : "-",
  ]);
  ws.addRow([
    "Sumber Skor",
    SCORE_SOURCE_LABELS[detail.scoreSummary.source],
    "Skor Keseluruhan",
    detail.access.canSeeOptionScores ? formatScore(detail.scoreSummary.overallScore) : "-",
  ]);
  ws.addRow([]);

  const headerRow = ws.addRow([
    "Klausul",
    "Kategori",
    "Pertanyaan",
    "Jawaban Auditee",
    "Kondisi Saat Ini",
    ...(detail.access.canSeeOptionScores
      ? ["Nilai Self", "Nilai Validasi Auditor", "Bobot"]
      : []),
    "Status Temuan",
    "Poin Temuan",
    "Deskripsi Temuan",
    "Tanggal NCA",
    "Tenggat",
    "Rencana Mitigasi",
    "Status Tindak Lanjut",
    "Daftar Evidence",
  ]);
  headerRow.font = { bold: true };

  for (const q of detail.questions) {
    const ans = q.answer;
    const selfOpt = q.options.find((o) => o.id === ans?.selfOptionId);
    const valOpt = q.options.find((o) => o.id === ans?.validatedOptionId);
    const evidenceText =
      ans?.evidences
        .filter((e) => !e.isRejected)
        .map((e) =>
          e.type === "FILE"
            ? e.originalName ?? "Berkas"
            : e.url
              ? `${e.description ?? "Tautan"} (${e.url})`
              : (e.description ?? "Tautan")
        )
        .join("; ") ?? "";

    ws.addRow([
      q.clauseCode,
      q.categoryName,
      q.questionText,
      ans?.isNa ? `N/A (${ans.naReason ?? ""})` : (selfOpt?.label ?? "-"),
      ans?.currentCondition ?? "",
      ...(detail.access.canSeeOptionScores
        ? [selfOpt?.score ?? "", valOpt?.score ?? "", q.weight]
        : []),
      ans?.finding?.statusLabel ?? "",
      ans?.finding?.point ?? "",
      ans?.finding?.description ?? "",
      ans?.finding?.ncaDate ?? ans?.selfNcaDate ?? "",
      ans?.finding?.dueDate ?? ans?.selfDueDate ?? "",
      ans?.finding?.mitigationPlan ?? ans?.selfMitigationPlan ?? "",
      ans?.finding ? FINDING_FOLLOW_UP_LABELS[ans.finding.followUpStatus] : "",
      evidenceText,
    ]);
  }

  ws.addRow([]);
  const summaryTitle = ws.addRow(["RINGKASAN SKOR PER KATEGORI"]);
  summaryTitle.font = { bold: true };
  const summaryHeader = ws.addRow([
    "Kategori",
    "Terjawab",
    "Berlaku",
    "Evidence Lengkap",
    ...(detail.access.canSeeOptionScores ? ["Skor Kategori"] : []),
  ]);
  summaryHeader.font = { bold: true };

  for (const cat of detail.scoreSummary.categories) {
    ws.addRow([
      cat.categoryName,
      cat.answeredCount,
      cat.applicableCount,
      cat.evidenceCompleteCount,
      ...(detail.access.canSeeOptionScores ? [formatScore(cat.score)] : []),
    ]);
  }

  ws.columns.forEach((col) => {
    col.width = 22;
  });

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

export async function buildMatrixExcelBuffer(
  data: AdminDashboardData
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Self Assesment";
  wb.created = new Date();

  const ws = wb.addWorksheet("Matriks Kepatuhan");
  ws.addRow(["MATRIKS KEPATUHAN DEPARTEMEN X KATEGORI"]);
  ws.addRow(["Periode", data.selectedPeriodName ?? "-", "Standar", data.selectedStandardCode ?? "-"]);
  ws.addRow([
    "Sumber Skor",
    data.scoreSource === "NONE" ? "-" : SCORE_SOURCE_LABELS[data.scoreSource],
    "Rata-rata Lintas Departemen",
    formatScore(data.overallCrossDepartmentScore),
  ]);
  ws.addRow([]);

  const header = ws.addRow([
    "Kode Departemen",
    "Nama Departemen",
    "Status Assessment",
    ...data.categories.map((c) => c.name),
    "Skor Keseluruhan",
  ]);
  header.font = { bold: true };

  const cellMap = new Map(
    data.cells.map((c) => [`${c.departmentId}::${c.categoryCode}`, c.score])
  );

  for (const dept of data.departments) {
    ws.addRow([
      dept.code,
      dept.name,
      ASSESSMENT_STATUS_LABELS[dept.status],
      ...data.categories.map((cat) => {
        const val = cellMap.get(`${dept.id}::${cat.code}`);
        return val === null || val === undefined ? "n/a" : Number(val.toFixed(2));
      }),
      dept.overallScore === null ? "n/a" : Number(dept.overallScore.toFixed(2)),
    ]);
  }

  ws.columns.forEach((col) => {
    col.width = 20;
  });

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

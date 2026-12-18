import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { AssessmentDetailView } from "@/modules/assessments";
import { buildAssessmentExcelBuffer } from "./excel-export";

function makeDetail(canSeeOptionScores: boolean): AssessmentDetailView {
  return {
    id: "asm-test-1",
    status: "COMPLETED",
    period: { id: "p1", name: "Audit 2026", year: 2026, status: "OPEN" },
    standard: {
      id: "s1",
      code: "ISO-37001",
      name: "Anti-Bribery Management Systems",
      version: "2016/2025",
    },
    department: {
      id: "d1",
      type: "DEPARTMENT",
      code: "TOP",
      name: "Top Management",
      divisionName: "Divisi Korporat",
      directorateName: "Direktorat Utama",
    },
    leadAuditeeName: "Kepala TOP",
    auditDate: "2026-06-01T00:00:00.000Z",
    auditTimeSlot: "09.00 - 11.00 WIB",
    location: "Kantor Pusat",
    room: "Ruang 3A",
    submittedAt: "2026-05-20T00:00:00.000Z",
    completedAt: "2026-06-02T00:00:00.000Z",
    auditors: [{ slot: "PRIMARY", id: "aud-1", name: "Auditor Utama" }],
    access: {
      canView: true,
      canDownloadEvidence: canSeeOptionScores,
      canAnswer: false,
      canSubmit: false,
      canReview: false,
      canSeeOptionScores,
      canSeeResultSummary: canSeeOptionScores,
      canManageFindingsAsAuditor: false,
      canUpdateMitigationAsAuditee: false,
    },
    questions: [
      {
        id: "q1",
        categoryCode: "4",
        categoryName: "Context of the Organization",
        categoryOrder: 1,
        clauseCode: "4.1",
        clauseTitle: "Memahami organisasi",
        questionText: "Apakah isu strategis terdokumentasi?",
        evidenceGuidance: "Risalah tinjauan konteks",
        weight: 1,
        allowNa: false,
        sortOrder: 1,
        options: [
          {
            id: "o1",
            label: "Belum diterapkan.",
            score: canSeeOptionScores ? 10 : null,
            sortOrder: 1,
          },
          {
            id: "o2",
            label: "Sudah diterapkan penuh.",
            score: canSeeOptionScores ? 100 : null,
            sortOrder: 2,
          },
        ],
        answer: {
          id: "a1",
          selfOptionId: "o2",
          selfFindingStatusCode: "COMPLIANCE",
          selfMitigationPlan: null,
          selfNcaDate: null,
          selfDueDate: null,
          validatedOptionId: "o2",
          currentCondition: "Dokumen lengkap.",
          isNa: false,
          naReason: null,
          naApproved: null,
          reviewDecision: "APPROVED",
          reviewNote: null,
          reviewedAt: "2026-06-02T00:00:00.000Z",
          evidences: [
            {
              id: "ev1",
              type: "LINK",
              originalName: null,
              mimeType: null,
              sizeBytes: null,
              url: "https://intranet.local/kebijakan",
              description: "Dokumen kebijakan",
              isRejected: false,
              rejectionNote: null,
              createdAt: "2026-05-19T00:00:00.000Z",
            },
          ],
          finding: {
            id: "f1",
            statusCode: "COMPLIANCE",
            statusLabel: "Compliance",
            point: 5,
            description: null,
            ncaDate: null,
            dueDate: null,
            reAuditDate: null,
            mitigationPlan: null,
            picName: null,
            followUpStatus: "CLOSED",
          },
        },
      },
    ],
    scoreSummary: {
      overallScore: 100,
      source: "VALIDATED",
      categories: [
        {
          categoryCode: "4",
          categoryName: "Context of the Organization",
          score: 100,
          answeredCount: 1,
          applicableCount: 1,
          evidenceCompleteCount: 1,
        },
      ],
    },
  };
}

describe("buildAssessmentExcelBuffer (PRD 6.9 & K8)", () => {
  it("menghasilkan workbook Excel valid dengan kolom nilai saat diakses Admin/Auditor", async () => {
    const buffer = await buildAssessmentExcelBuffer(makeDetail(true));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<ExcelJS.Xlsx["load"]>[0]);

    const ws = wb.worksheets[0];
    expect(ws).toBeDefined();
    const headerRow = ws?.getRow(8).values;
    expect(Array.isArray(headerRow)).toBe(true);
    expect(headerRow).toContain("Nilai Self");
    expect(headerRow).toContain("Nilai Validasi Auditor");
  });

  it("menyembunyikan kolom nilai angka opsi pada ekspor Auditee (PRD K8)", async () => {
    const buffer = await buildAssessmentExcelBuffer(makeDetail(false));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<ExcelJS.Xlsx["load"]>[0]);

    const ws = wb.worksheets[0];
    const headerRow = ws?.getRow(8).values;
    expect(headerRow).not.toContain("Nilai Self");
    expect(headerRow).not.toContain("Nilai Validasi Auditor");
  });
});

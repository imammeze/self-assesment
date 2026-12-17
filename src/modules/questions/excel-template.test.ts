import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { parseQuestionWorkbook } from "./excel-import";
import {
  buildQuestionImportTemplateBuffer,
  QUESTION_TEMPLATE_HEADERS,
} from "./excel-template";

describe("buildQuestionImportTemplateBuffer", () => {
  it("menghasilkan workbook template dengan header standar dan referensi database nyata tanpa baris pertanyaan karangan", async () => {
    const buffer = await buildQuestionImportTemplateBuffer({
      standard: {
        code: "ISO-37001",
        name: "Anti-Bribery Management System",
        version: "2025",
      },
      categories: [
        {
          standardCode: "ISO-37001",
          code: "CAT-1",
          name: "Context of the Organization",
        },
      ],
      clauses: [
        {
          standardCode: "ISO-37001",
          categoryName: "Context of the Organization",
          code: "4.1",
          title: "Memahami Organisasi dan Konteksnya",
        },
      ],
      orgUnits: [
        {
          typeLabel: "Departemen",
          code: "HCM",
          name: "Human Capital Management",
          parentCode: "CORP",
        },
      ],
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      buffer as unknown as Parameters<ExcelJS.Xlsx["load"]>[0]
    );

    const mainSheet = wb.getWorksheet("MASTER QUESTION");
    const refSheet = wb.getWorksheet("Referensi Database");
    expect(mainSheet).toBeDefined();
    expect(refSheet).toBeDefined();

    const headerValues = QUESTION_TEMPLATE_HEADERS.map((_, idx) =>
      String(mainSheet!.getRow(1).getCell(idx + 1).value ?? "")
    );
    expect(headerValues).toEqual([...QUESTION_TEMPLATE_HEADERS]);

    // Template kosong siap isi harus bisa dibaca parser dengan 0 baris dan tanpa error header.
    const emptyPreview = await parseQuestionWorkbook(buffer);
    expect(emptyPreview.sheetName).toBe("MASTER QUESTION");
    expect(emptyPreview.totalQuestionRows).toBe(0);
    expect(emptyPreview.issues).toHaveLength(0);
  });

  it("kompatibel penuh dengan parseQuestionWorkbook saat baris pertanyaan diisi pada template", async () => {
    const templateBuffer = await buildQuestionImportTemplateBuffer({
      standard: null,
      categories: [],
      clauses: [],
      orgUnits: [],
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      templateBuffer as unknown as Parameters<ExcelJS.Xlsx["load"]>[0]
    );
    const mainSheet = wb.getWorksheet("MASTER QUESTION")!;
    mainSheet.addRow([
      1,
      "Leadership",
      "5.1",
      "Kepemimpinan dan Komitmen",
      "Apakah pimpinan menetapkan kebijakan anti penyuapan?",
      "TOP, HCM",
      1.5,
      "SK Kebijakan bertanda tangan Direksi",
      "Tidak",
      "Belum ditetapkan",
      "Masih berupa draf",
      "Sudah disahkan",
      "Sudah disosialisasikan",
      "Sudah dievaluasi berkala",
    ]);
    mainSheet.addRow([
      2,
      "Support",
      "7.2",
      "Kompetensi",
      "Apakah pelatihan kesadaran anti penyuapan dilaksanakan?",
      "ALL",
      "",
      "",
      "Ya",
    ]);

    const filledBuffer = Buffer.from(await wb.xlsx.writeBuffer());
    const preview = await parseQuestionWorkbook(filledBuffer);

    expect(preview.totalQuestionRows).toBe(2);
    expect(preview.issues).toHaveLength(0);
    expect(preview.validRows).toHaveLength(2);

    expect(preview.validRows[0]).toMatchObject({
      categoryName: "Leadership",
      clauseCode: "5.1",
      clauseTitle: "Kepemimpinan dan Komitmen",
      departmentCodes: ["TOP", "HCM"],
      allDepartments: false,
      weight: 1.5,
      evidenceGuidance: "SK Kebijakan bertanda tangan Direksi",
      allowNa: false,
    });
    expect(preview.validRows[0]?.options.map((o) => o.score)).toEqual([
      10, 40, 60, 80, 100,
    ]);

    expect(preview.validRows[1]).toMatchObject({
      categoryName: "Support",
      clauseCode: "7.2",
      allDepartments: true,
      weight: 1,
      allowNa: true,
    });
    expect(preview.validRows[1]?.options).toHaveLength(5);
  });
});

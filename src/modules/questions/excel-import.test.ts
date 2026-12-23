import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  buildExcelImportBatchPlan,
  parseQuestionWorkbook,
  resolveImportTargetUnits,
} from "./excel-import";

async function buildWorkbookBuffer(
  rows: Array<Array<string | number | null>>,
  sheetName = "MASTER QUESTION"
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  for (const row of rows) {
    ws.addRow(row);
  }
  const arrayBuffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(arrayBuffer);
}

describe("parseQuestionWorkbook (PRD 6.3 & K3)", () => {
  it("menghitung pertanyaan hanya dari baris dengan kolom Question terisi dan memetakan opsi kustom", async () => {
    const buffer = await buildWorkbookBuffer([
      [
        "Number",
        "Category",
        "Clause",
        "Clause Title",
        "Question",
        "Department",
        "Weight",
        "Evidence Guidance",
        "Allow N/A",
        "Option 1",
        "Option 2",
        "Option 3",
      ],
      [
        1,
        "Context of the Organization",
        "4.1",
        "Memahami organisasi dan konteksnya",
        "Apakah isu eksternal dan internal telah diidentifikasi?",
        "TOP, HCM",
        2,
        "Risalah tinjauan konteks tahunan",
        "Tidak",
        "Belum ada identifikasi isu.",
        "Sebagian isu diidentifikasi informal.",
        "Seluruh isu terdokumentasi dan ditinjau berkala.",
      ],
      // Baris tanpa teks Question (harus diabaikan walau ada angka di kolom Number)
      [2, "Context of the Organization", "4.1", "Judul", "", "TOP", 1, "", "", "", "", ""],
      // Baris tanpa nomor urut tetapi Question terisi (harus tetap dihitung)
      [
        null,
        "Leadership",
        "5.1",
        "Kepemimpinan dan komitmen",
        "Apakah kebijakan anti penyuapan telah disahkan?",
        "ALL",
        "",
        "Dokumen kebijakan bertanda tangan",
        "Ya",
        "",
        "",
        "",
      ],
    ]);

    const preview = await parseQuestionWorkbook(buffer);
    expect(preview.sheetName).toBe("MASTER QUESTION");
    expect(preview.totalQuestionRows).toBe(2);
    expect(preview.issues).toHaveLength(0);
    expect(preview.validRows).toHaveLength(2);

    const first = preview.validRows[0];
    expect(first?.categoryName).toBe("Context of the Organization");
    expect(first?.clauseCode).toBe("4.1");
    expect(first?.departmentCodes).toEqual(["TOP", "HCM"]);
    expect(first?.allDepartments).toBe(false);
    expect(first?.weight).toBe(2);
    expect(first?.allowNa).toBe(false);
    expect(first?.options).toHaveLength(3);
    expect(first?.options[0]?.score).toBe(10);
    expect(first?.options[2]?.score).toBe(60);

    const second = preview.validRows[1];
    expect(second?.allDepartments).toBe(true);
    expect(second?.allowNa).toBe(true);
    expect(second?.options).toHaveLength(5);
    expect(second?.options[4]?.score).toBe(100);
  });

  it("menandai baris tidak lengkap (misal Category atau Clause kosong seperti baris 1699 PLO) tanpa membuangnya diam-diam", async () => {
    const buffer = await buildWorkbookBuffer([
      ["Number", "Column2", "Clause", "Question", "Department"],
      [1, "Operation", "8.5.1", "Apakah pengendalian keuangan diterapkan?", "PLO"],
      [null, "", "", "Apakah verifikasi pihak ketiga terdokumentasi?", "PLO"],
    ]);

    const preview = await parseQuestionWorkbook(buffer);
    expect(preview.totalQuestionRows).toBe(2);
    expect(preview.validRows).toHaveLength(1);
    expect(preview.issues).toHaveLength(1);
    expect(preview.issues[0]?.rowNumber).toBe(3);
    expect(preview.issues[0]?.reasons).toEqual([
      "Kategori (Category) kosong.",
      "Nomor klausul (Clause) kosong.",
    ]);
  });

  it("menolak berkas bila kolom Question tidak ditemukan", async () => {
    const buffer = await buildWorkbookBuffer([
      ["Kategori", "Klausul"],
      ["Leadership", "5.1"],
    ]);

    await expect(parseQuestionWorkbook(buffer)).rejects.toThrow(
      /Question|Pertanyaan/i
    );
  });

  it("membaca format MASTER QUESTION asli (Column2=Unit, Clause=Kategori, Child=Klausul, Response/Score vertikal)", async () => {
    const buffer = await buildWorkbookBuffer([
      ["Number", "Column2", "Clause", "Child", "Question", "Response", "Score"],
      [
        1,
        "HCM",
        "Context of the Organization",
        "4.1 Memahami Organisasi dan Konteksnya",
        "Bagaimana Divisi HCM menentukan isu internal dan eksternal?",
        "Belum ada pemahaman formal",
        10,
      ],
      [null, null, null, null, null, "Pemahaman dasar", 40],
      [null, null, null, null, null, "Ditinjau berkala", 60],
      [null, null, null, null, null, "Didukung analisis data", 80],
      [null, null, null, null, null, "Terintegrasi strategis", 100],
      [
        null,
        "",
        "",
        "8.5.1 Pengendalian Rekan Bisnis",
        "Apakah tersedia prosedur pengendalian rekan bisnis?",
        "Belum ada",
        10,
      ],
      [null, null, null, null, null, "Sudah ada", 100],
    ]);

    const preview = await parseQuestionWorkbook(buffer);
    expect(preview.totalQuestionRows).toBe(2);
    expect(preview.validRows).toHaveLength(1);
    expect(preview.issues).toHaveLength(1);

    const row = preview.validRows[0];
    expect(row?.departmentCodes).toEqual(["HCM"]);
    expect(row?.allDepartments).toBe(false);
    expect(row?.categoryName).toBe("Context of the Organization");
    expect(row?.clauseCode).toBe("4.1");
    expect(row?.clauseTitle).toBe("Memahami Organisasi dan Konteksnya");
    expect(row?.options).toHaveLength(5);
    expect(row?.options[0]).toEqual({
      label: "Belum ada pemahaman formal",
      score: 10,
      sortOrder: 1,
    });
    expect(row?.options[4]?.score).toBe(100);
  });

  it("mencocokkan kode unit ke OrgUnit dan tidak membocorkan kode tak dikenal menjadi semua unit", () => {
    const unitByCode = new Map([["HCM", "unit-hcm"]]);

    const matched = resolveImportTargetUnits(
      { departmentCodes: ["HCM"], allDepartments: false },
      unitByCode
    );
    expect(matched).toEqual({
      allUnits: false,
      matchedUnitIds: ["unit-hcm"],
      unknownCodes: [],
    });

    const unknown = resolveImportTargetUnits(
      { departmentCodes: ["TOP"], allDepartments: false },
      unitByCode
    );
    expect(unknown).toEqual({
      allUnits: false,
      matchedUnitIds: [],
      unknownCodes: ["TOP"],
    });
  });

  it("menyusun batch plan impor massal tanpa bentrok kode kategori dan tanpa duplikasi klausul", () => {
    let seq = 0;
    const plan = buildExcelImportBatchPlan({
      standardId: "std-1",
      adminId: "admin-1",
      existingCategories: [
        {
          id: "cat-existing",
          name: "Context of the Organization",
          code: "CAT-2",
          sortOrder: 3,
        },
      ],
      existingClauses: [
        { id: "cls-existing", code: "4.1", sortOrder: 1 },
      ],
      unitByCode: new Map([
        ["HCM", "unit-hcm"],
        ["PLO", "unit-plo"],
      ]),
      generateId: () => `id-${++seq}`,
      validRows: [
        {
          rowNumber: 2,
          categoryName: "Context of the Organization",
          clauseCode: "4.1",
          clauseTitle: "Memahami Organisasi",
          questionText: "Pertanyaan 1?",
          departmentCodes: ["HCM"],
          allDepartments: false,
          weight: 1,
          evidenceGuidance: null,
          allowNa: false,
          options: [
            { label: "Tidak ada", score: 10, sortOrder: 1 },
            { label: "Lengkap", score: 100, sortOrder: 2 },
          ],
        },
        {
          rowNumber: 3,
          categoryName: "Leadership",
          clauseCode: "5.1",
          clauseTitle: "Kepemimpinan",
          questionText: "Pertanyaan 2?",
          departmentCodes: ["HCM", "UNKNOWN"],
          allDepartments: false,
          weight: 2,
          evidenceGuidance: "SK Kebijakan",
          allowNa: true,
          options: [
            { label: "Belum", score: 20, sortOrder: 1 },
            { label: "Sudah", score: 100, sortOrder: 2 },
          ],
        },
        {
          rowNumber: 4,
          categoryName: "Leadership",
          clauseCode: "5.1",
          clauseTitle: "Kepemimpinan",
          questionText: "Pertanyaan 3?",
          departmentCodes: [],
          allDepartments: true,
          weight: 1,
          evidenceGuidance: null,
          allowNa: false,
          options: [
            { label: "Belum", score: 20, sortOrder: 1 },
            { label: "Sudah", score: 100, sortOrder: 2 },
          ],
        },
      ],
    });

    expect(plan.newCategories).toHaveLength(1);
    expect(plan.newCategories[0]).toMatchObject({
      code: "CAT-3",
      name: "Leadership",
      sortOrder: 4,
    });
    expect(plan.newClauses).toHaveLength(1);
    expect(plan.newClauses[0]).toMatchObject({
      code: "5.1",
      categoryId: plan.newCategories[0]!.id,
      sortOrder: 2,
    });
    expect(plan.newQuestions).toHaveLength(3);
    expect(plan.newQuestions[0]).toMatchObject({
      categoryId: "cat-existing",
      clauseId: "cls-existing",
      sortOrder: 1,
      allUnits: false,
    });
    expect(plan.newQuestions[2]).toMatchObject({
      categoryId: plan.newCategories[0]!.id,
      clauseId: plan.newClauses[0]!.id,
      sortOrder: 3,
      allUnits: true,
    });
    expect(plan.newOptions).toHaveLength(6);
    expect(plan.newTargets).toHaveLength(2);
    expect(plan.unknownDepartments).toEqual(["UNKNOWN"]);
  });

  it("membaca multi-sheet berbasis kode unit auditee dengan header Area, Klausul ISO, Pertanyaan Audit, dan Control Poin", async () => {
    const wb = new ExcelJS.Workbook();

    const summaryWs = wb.addWorksheet("Summary");
    summaryWs.addRow(["Ringkasan Audit Internal"]);
    summaryWs.addRow(["Total Unit", 2]);

    const pcuWs = wb.addWorksheet("PCU");
    pcuWs.addRow(["CHECKLIST AUDIT INTERNAL ISO 45001 - PEOPLE AND CULTURE (PCU)"]);
    pcuWs.addRow(["Tanggal audit", ""]);
    pcuWs.addRow([
      "No",
      "Klausul ISO 45001",
      "Area",
      "Judul Klausul",
      "Pertanyaan Audit",
      "Kondisi yang Diharapkan",
      "Control Poin / Bukti Sampel",
    ]);
    // Baris pemisah seksi tanpa pertanyaan harus dilewati otomatis.
    pcuWs.addRow(["4. CONTEXT OF THE ORGANIZATION"]);
    pcuWs.addRow([
      1,
      "4.1",
      "Context of the organization",
      "Konteks organisasi",
      "Isu internal dan eksternal apa yang memengaruhi K3 pada fungsi PCU?",
      "Daftar isu spesifik fungsi",
      "Register isu/SWOT K3, MoM",
    ]);

    const farWs = wb.addWorksheet("FAR");
    farWs.addRow([
      "No",
      "Klausul ISO 45001",
      "Area",
      "Judul Klausul",
      "Pertanyaan Audit",
      "Control Poin / Bukti Sampel",
    ]);
    farWs.addRow([
      1,
      "5.1",
      "Leadership",
      "Kepemimpinan dan komitmen",
      "Bagaimana peran pimpinan FAR dalam mendukung K3?",
      "Notulen tinjauan manajemen",
    ]);

    const buffer = new Uint8Array(await wb.xlsx.writeBuffer());
    const preview = await parseQuestionWorkbook(buffer, {
      knownUnitCodes: ["PCU", "FAR"],
    });

    expect(preview.sheetName).toBe("2 lembar (PCU, FAR)");
    expect(preview.totalQuestionRows).toBe(2);
    expect(preview.issues).toHaveLength(0);
    expect(preview.validRows).toHaveLength(2);

    expect(preview.validRows[0]).toMatchObject({
      categoryName: "Context of the organization",
      clauseCode: "4.1",
      clauseTitle: "Konteks organisasi",
      departmentCodes: ["PCU"],
      allDepartments: false,
      evidenceGuidance: "Register isu/SWOT K3, MoM",
    });
    expect(preview.validRows[1]).toMatchObject({
      categoryName: "Leadership",
      clauseCode: "5.1",
      clauseTitle: "Kepemimpinan dan komitmen",
      departmentCodes: ["FAR"],
      allDepartments: false,
      evidenceGuidance: "Notulen tinjauan manajemen",
    });
  });

  it("tetap dapat membaca sheet unit auditee walau header pertanyaan memakai istilah non-standar (Checklist / Pernyataan)", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("TOP");
    ws.addRow(["No", "Klausul", "Area", "Judul Klausul", "Checklist"]);
    ws.addRow([
      1,
      "4.1",
      "Context of the organization",
      "Konteks",
      "Apakah organisasi telah menetapkan isu strategis?",
    ]);

    const buffer = new Uint8Array(await wb.xlsx.writeBuffer());
    const preview = await parseQuestionWorkbook(buffer, {
      knownUnitCodes: ["TOP"],
    });

    expect(preview.totalQuestionRows).toBe(1);
    expect(preview.validRows[0]).toMatchObject({
      departmentCodes: ["TOP"],
      allDepartments: false,
      clauseCode: "4.1",
      questionText: "Apakah organisasi telah menetapkan isu strategis?",
    });
  });

  it("melewati pertanyaan identik, memperbarui pertanyaan yang berbeda, dan memperbarui judul klausul yang berubah", () => {
    let seq = 0;
    const plan = buildExcelImportBatchPlan({
      standardId: "std-1",
      adminId: "admin-1",
      existingCategories: [
        {
          id: "cat-1",
          name: "Context of the Organization",
          code: "CAT-1",
          sortOrder: 1,
        },
      ],
      existingClauses: [
        {
          id: "cls-41",
          code: "4.1",
          title: "Judul Lama 4.1",
          sortOrder: 1,
        },
      ],
      existingQuestions: [
        {
          id: "q-same",
          categoryId: "cat-1",
          clauseId: "cls-41",
          text: "Bagaimana isu internal ditetapkan?",
          weight: 1,
          evidenceGuidance: "Register isu",
          allowNa: false,
          allUnits: false,
          targetOrgUnitIds: ["unit-pcu"],
          options: [
            { label: "Belum", score: 10, sortOrder: 1 },
            { label: "Sudah", score: 100, sortOrder: 2 },
          ],
        },
        {
          id: "q-diff",
          categoryId: "cat-1",
          clauseId: "cls-41",
          text: "Bagaimana isu eksternal ditinjau?",
          weight: 1,
          evidenceGuidance: "Catatan lama",
          allowNa: false,
          allUnits: false,
          targetOrgUnitIds: ["unit-pcu"],
          options: [
            { label: "Belum", score: 10, sortOrder: 1 },
            { label: "Sudah", score: 100, sortOrder: 2 },
          ],
        },
      ],
      unitByCode: new Map([
        ["PCU", "unit-pcu"],
        ["FAR", "unit-far"],
      ]),
      generateId: () => `imp-${++seq}`,
      validRows: [
        // 1. Sama persis -> dilewati, tetapi judul klausul 4.1 berbeda -> diperbarui
        {
          rowNumber: 2,
          categoryName: "Context of the Organization",
          clauseCode: "4.1",
          clauseTitle: "Memahami Organisasi dan Konteksnya",
          questionText: "Bagaimana isu internal ditetapkan?",
          departmentCodes: ["PCU"],
          allDepartments: false,
          weight: 1,
          evidenceGuidance: "Register isu",
          allowNa: false,
          options: [
            { label: "Belum", score: 10, sortOrder: 1 },
            { label: "Sudah", score: 100, sortOrder: 2 },
          ],
        },
        // 2. Soal sama tetapi bobot, panduan evidence, dan opsi berubah -> diperbarui
        {
          rowNumber: 3,
          categoryName: "Context of the Organization",
          clauseCode: "4.1",
          clauseTitle: "Memahami Organisasi dan Konteksnya",
          questionText: "Bagaimana isu eksternal ditinjau?",
          departmentCodes: ["PCU"],
          allDepartments: false,
          weight: 2,
          evidenceGuidance: "MoM Tinjauan Manajemen",
          allowNa: true,
          options: [
            { label: "Belum ada", score: 20, sortOrder: 1 },
            { label: "Sudah lengkap", score: 100, sortOrder: 2 },
          ],
        },
        // 3. Teks sama dengan q-same tetapi untuk unit berbeda (FAR) -> dibuat baru untuk FAR
        {
          rowNumber: 4,
          categoryName: "Context of the Organization",
          clauseCode: "4.1",
          clauseTitle: "Memahami Organisasi dan Konteksnya",
          questionText: "Bagaimana isu internal ditetapkan?",
          departmentCodes: ["FAR"],
          allDepartments: false,
          weight: 1,
          evidenceGuidance: "Register isu",
          allowNa: false,
          options: [
            { label: "Belum", score: 10, sortOrder: 1 },
            { label: "Sudah", score: 100, sortOrder: 2 },
          ],
        },
        // 4. Duplikat baris #3 dalam file Excel yang sama -> dilewati
        {
          rowNumber: 5,
          categoryName: "Context of the Organization",
          clauseCode: "4.1",
          clauseTitle: "Memahami Organisasi dan Konteksnya",
          questionText: "Bagaimana isu internal ditetapkan?",
          departmentCodes: ["FAR"],
          allDepartments: false,
          weight: 1,
          evidenceGuidance: "Register isu",
          allowNa: false,
          options: [
            { label: "Belum", score: 10, sortOrder: 1 },
            { label: "Sudah", score: 100, sortOrder: 2 },
          ],
        },
      ],
    });

    expect(plan.newCategories).toHaveLength(0);
    expect(plan.newClauses).toHaveLength(0);
    expect(plan.clauseUpdates).toEqual([
      { id: "cls-41", title: "Memahami Organisasi dan Konteksnya" },
    ]);
    expect(plan.skippedDuplicateCount).toBe(2);
    expect(plan.newQuestions).toHaveLength(1);
    expect(plan.newTargets).toHaveLength(1);
    expect(plan.newTargets[0]?.orgUnitId).toBe("unit-far");
    expect(plan.updatedQuestions).toEqual([
      {
        id: "q-diff",
        categoryId: "cat-1",
        text: "Bagaimana isu eksternal ditinjau?",
        weight: 2,
        evidenceGuidance: "MoM Tinjauan Manajemen",
        allowNa: true,
        optionsChanged: true,
      },
    ]);
    expect(plan.replacementOptions).toHaveLength(2);
  });

  it("melewati baris pemisah bab yang di-merge secara horizontal across kolom agar tidak terbaca sebagai pertanyaan", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("CCO");

    ws.addRow([
      "No",
      "Klausul ISO 37001",
      "Area",
      "Judul Klausul",
      "Pertanyaan Audit",
      "Control Poin / Bukti Sampel",
    ]);

    // Baris 2: banner bab yang di-merge dari kolom A sampai F (seperti 4. CONTEXT OF THE ORGANIZATION)
    ws.addRow(["4. CONTEXT OF THE ORGANIZATION"]);
    ws.mergeCells("A2:F2");

    // Baris 3: pertanyaan nyata
    ws.addRow([
      1,
      "4.1",
      "Context of the organization",
      "Memahami organisasi",
      "Isu internal dan eksternal apa yang memengaruhi risiko penyuapan?",
      "Register isu/SWOT fungsi",
    ]);

    // Baris 4: banner bab tanpa merge yang menyalin teks yang sama ke kolom klausul, area, dan pertanyaan
    ws.addRow([
      null,
      "5. LEADERSHIP",
      "5. LEADERSHIP",
      "5. LEADERSHIP",
      "5. LEADERSHIP",
      "5. LEADERSHIP",
    ]);

    // Baris 5: pertanyaan nyata kedua
    ws.addRow([
      2,
      "5.1",
      "Leadership",
      "Kepemimpinan",
      "Bagaimana komitmen pimpinan puncak?",
      "Kebijakan anti penyuapan",
    ]);

    const buffer = new Uint8Array(await wb.xlsx.writeBuffer());
    const preview = await parseQuestionWorkbook(buffer, {
      knownUnitCodes: ["CCO"],
    });

    expect(preview.totalQuestionRows).toBe(2);
    expect(preview.issues).toHaveLength(0);
    expect(preview.validRows).toHaveLength(2);
    expect(preview.validRows[0]?.clauseCode).toBe("4.1");
    expect(preview.validRows[1]?.clauseCode).toBe("5.1");
  });
});

import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { parseQuestionWorkbook, resolveImportTargetUnits } from "./excel-import";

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
});

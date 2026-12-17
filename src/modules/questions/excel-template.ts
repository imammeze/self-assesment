import ExcelJS from "exceljs";
import { DEFAULT_OPTION_LABELS, DEFAULT_OPTION_SCORES } from "./constants";

export interface QuestionTemplateContext {
  standard: { code: string; name: string; version: string } | null;
  categories: Array<{ standardCode: string; code: string; name: string }>;
  clauses: Array<{
    standardCode: string;
    categoryName: string;
    code: string;
    title: string;
  }>;
  orgUnits: Array<{
    typeLabel: string;
    code: string;
    name: string;
    parentCode: string | null;
  }>;
}

export const QUESTION_TEMPLATE_HEADERS = [
  "Number",
  "Category",
  "Clause",
  "Clause Title",
  "Question",
  "Department",
  "Weight",
  "Evidence Guidance",
  "Allow N/A",
  `Option 1 (${DEFAULT_OPTION_SCORES[0]})`,
  `Option 2 (${DEFAULT_OPTION_SCORES[1]})`,
  `Option 3 (${DEFAULT_OPTION_SCORES[2]})`,
  `Option 4 (${DEFAULT_OPTION_SCORES[3]})`,
  `Option 5 (${DEFAULT_OPTION_SCORES[4]})`,
] as const;

const COLUMN_WIDTHS = [10, 28, 14, 34, 52, 22, 12, 36, 13, 28, 28, 28, 28, 28];

const HEADER_FILL: ExcelJS.FillPattern = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FF033C8B" },
};

const SUBHEADER_FILL: ExcelJS.FillPattern = {
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: "FFEBF1F9" },
};

const HEADER_FONT: Partial<ExcelJS.Font> = {
  bold: true,
  color: { argb: "FFFFFFFF" },
};

export async function buildQuestionImportTemplateBuffer(
  ctx: QuestionTemplateContext
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Self Assesment";
  wb.created = new Date();

  const mainSheet = wb.addWorksheet("MASTER QUESTION");
  mainSheet.views = [{ state: "frozen", ySplit: 1 }];

  const headerRow = mainSheet.addRow([...QUESTION_TEMPLATE_HEADERS]);
  headerRow.height = 24;
  headerRow.eachCell((cell) => {
    cell.fill = HEADER_FILL;
    cell.font = HEADER_FONT;
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
  });

  COLUMN_WIDTHS.forEach((width, index) => {
    const col = mainSheet.getColumn(index + 1);
    col.width = width;
  });

  // Validasi Allow N/A pada 500 baris siap isi tanpa menyisipkan pertanyaan karangan.
  for (let rowNum = 2; rowNum <= 501; rowNum += 1) {
    mainSheet.getCell(`I${rowNum}`).dataValidation = {
      type: "list",
      allowBlank: true,
      formulae: ['"Ya,Tidak"'],
      showErrorMessage: false,
    };
  }

  const refSheet = wb.addWorksheet("Referensi Database");
  refSheet.getColumn(1).width = 24;
  refSheet.getColumn(2).width = 28;
  refSheet.getColumn(3).width = 24;
  refSheet.getColumn(4).width = 58;

  const titleRow = refSheet.addRow([
    "TEMPLATE IMPOR BANK PERTANYAAN - REFERENSI DATABASE",
  ]);
  titleRow.font = { bold: true, size: 12 };
  refSheet.addRow([
    "Standar Tujuan",
    ctx.standard
      ? `${ctx.standard.code} - ${ctx.standard.name} (${ctx.standard.version})`
      : "Semua standar ISO aktif (pilih Standar ISO tujuan di dialog Impor Excel)",
  ]);
  refSheet.addRow([]);

  const guideTitle = refSheet.addRow(["1. PANDUAN KOLOM LEMBAR MASTER QUESTION"]);
  guideTitle.font = { bold: true };
  const guideHeader = refSheet.addRow([
    "Nama Kolom",
    "Wajib / Opsional",
    "Pemetaan Database",
    "Aturan Pengisian",
  ]);
  guideHeader.eachCell((cell) => {
    cell.fill = SUBHEADER_FILL;
    cell.font = { bold: true };
  });

  const columnRules: Array<[string, string, string, string]> = [
    ["Number", "Opsional", "-", "Nomor urut referensi (boleh kosong). Hanya baris dengan kolom Question terisi yang diimpor."],
    ["Category", "Wajib", "categories.name", "Nama kategori/aspek. Jika belum ada di standar tujuan, otomatis dibuatkan saat impor."],
    ["Clause", "Wajib", "clauses.code", "Kode klausul (contoh: 4.1 atau A.5.1). Jika belum ada di standar tujuan, otomatis dibuatkan."],
    ["Clause Title", "Disarankan", "clauses.title", "Judul klausul baru. Jika kosong pada klausul baru, diisi otomatis 'Klausul <Kode>'."],
    ["Question", "Wajib", "questions.text", "Teks pertanyaan audit lengkap."],
    ["Department", "Opsional", "question_target_units", "Isi kode unit auditee (pisahkan koma jika lebih dari satu), atau isi ALL / biarkan kosong untuk semua unit."],
    ["Weight", "Opsional", "questions.weight", "Angka bobot positif (contoh: 1 atau 1,5). Kosong = 1."],
    ["Evidence Guidance", "Opsional", "questions.evidence_guidance", "Panduan dokumen bukti yang diharapkan dari auditee."],
    ["Allow N/A", "Opsional", "questions.allow_na", "Isi Ya atau Tidak. Kosong = Tidak."],
    [
      "Option 1..5",
      "Opsional",
      "question_options",
      `Boleh kosong untuk memakai 5 tingkat standar (${DEFAULT_OPTION_SCORES.join(", ")}). Jika diisi manual, minimal isi 2 opsi. Contoh default tingkat 1: '${DEFAULT_OPTION_LABELS[0]}'`,
    ],
  ];
  for (const rule of columnRules) {
    const r = refSheet.addRow(rule);
    r.getCell(4).alignment = { wrapText: true };
  }

  refSheet.addRow([]);
  const unitTitle = refSheet.addRow(["2. UNIT AUDITEE TERDAFTAR DI DATABASE"]);
  unitTitle.font = { bold: true };
  const unitHeader = refSheet.addRow(["Kode Unit", "Nama Unit", "Tipe", "Unit Induk"]);
  unitHeader.eachCell((cell) => {
    cell.fill = SUBHEADER_FILL;
    cell.font = { bold: true };
  });

  refSheet.addRow([
    "ALL",
    "Semua unit auditee aktif (berlaku lintas seluruh unit)",
    "Khusus",
    "-",
  ]);
  if (ctx.orgUnits.length === 0) {
    refSheet.addRow([
      "-",
      "Belum ada unit auditee aktif di menu Struktur Organisasi.",
      "-",
      "-",
    ]);
  } else {
    for (const unit of ctx.orgUnits) {
      refSheet.addRow([
        unit.code,
        unit.name,
        unit.typeLabel,
        unit.parentCode ?? "Tanpa induk",
      ]);
    }
  }

  refSheet.addRow([]);
  const clauseTitle = refSheet.addRow(["3. KATEGORI & KLAUSUL AKTIF DI DATABASE"]);
  clauseTitle.font = { bold: true };
  const clauseHeader = refSheet.addRow([
    "Standar ISO",
    "Category",
    "Clause",
    "Clause Title",
  ]);
  clauseHeader.eachCell((cell) => {
    cell.fill = SUBHEADER_FILL;
    cell.font = { bold: true };
  });

  if (ctx.clauses.length === 0 && ctx.categories.length === 0) {
    refSheet.addRow([
      ctx.standard?.code ?? "-",
      "Belum ada kategori atau klausul aktif di database (akan dibuat otomatis saat impor).",
      "-",
      "-",
    ]);
  } else if (ctx.clauses.length > 0) {
    for (const cl of ctx.clauses) {
      refSheet.addRow([cl.standardCode, cl.categoryName, cl.code, cl.title]);
    }
  } else {
    for (const cat of ctx.categories) {
      refSheet.addRow([cat.standardCode, cat.name, "-", "(Belum ada klausul di kategori ini)"]);
    }
  }

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}

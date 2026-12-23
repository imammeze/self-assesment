import ExcelJS from "exceljs";
import {
  DEFAULT_OPTION_LABELS,
  DEFAULT_OPTION_SCORES,
  type ExcelImportPreview,
  type ExcelRowIssue,
  type ParsedOptionDraft,
  type ParsedQuestionRow,
} from "./constants";

export {
  DEFAULT_OPTION_LABELS,
  DEFAULT_OPTION_SCORES,
  type ExcelImportPreview,
  type ExcelRowIssue,
  type ParsedOptionDraft,
  type ParsedQuestionRow,
};

function normalizeHeader(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\r\n]+/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function cellToString(cell: ExcelJS.Cell): string {
  const value = cell.value;
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value).trim();
  }
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "object") {
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join("").trim();
    }
    if ("result" in value && value.result !== undefined && value.result !== null) {
      return String(value.result).trim();
    }
    if ("text" in value && typeof value.text === "string") {
      return value.text.trim();
    }
  }
  return "";
}

interface ColumnMap {
  isLegacyMasterFormat: boolean;
  category?: number;
  clause?: number;
  clauseTitle?: number;
  question?: number;
  department?: number;
  weight?: number;
  evidenceGuidance?: number;
  allowNa?: number;
  response?: number;
  score?: number;
  options: Array<{ index: number; score: number }>;
}

const HEADER_ALIASES = {
  category: [
    "category",
    "kategori",
    "aspect",
    "aspek",
    "area",
    "area proses",
    "klasifikasi",
  ],
  clause: ["clause", "klausul", "no klausul", "clause code", "kode klausul"],
  clauseTitle: [
    "clause title",
    "judul klausul",
    "sub clause",
    "subclause",
    "requirement",
    "persyaratan",
  ],
  question: [
    "question",
    "pertanyaan",
    "audit question",
    "pertanyaan audit",
    "daftar pertanyaan",
    "uraian pertanyaan",
    "butir pertanyaan",
    "item pertanyaan",
    "kriteria audit",
    "pertanyaan self assessment",
    "soal",
  ],
  questionFallback: [
    "pernyataan",
    "checklist",
    "uraian",
    "deskripsi",
    "indikator",
    "self assessment",
    "item",
    "kriteria",
  ],
  department: [
    "department",
    "departemen",
    "divisi",
    "division",
    "unit",
    "target",
    "pic",
    "auditee",
  ],
  weight: ["weight", "bobot"],
  evidenceGuidance: [
    "evidence guidance",
    "panduan evidence",
    "control point",
    "control point evidence",
    "control poin",
    "control poin bukti sampel",
    "bukti sampel",
    "panduan bukti",
    "dokumen bukti",
    "evidence",
    "bukti",
  ],
  allowNa: ["allow na", "allow n a", "boleh na", "boleh n a", "na"],
  response: ["response", "jawaban", "opsi jawaban"],
  score: ["score", "skor", "nilai"],
};

const NON_QUESTION_SHEET_NAMES = new Set([
  "SUMMARY",
  "REKAP",
  "DASHBOARD",
  "DASHBOARD AUDIT",
  "COVER",
  "PETUNJUK",
  "README",
  "GUIDE",
  "REFERENSI",
  "DROPDOWN",
  "LIST",
  "INFO",
]);

const GENERIC_SHEET_NAMES = new Set([
  "MASTER QUESTION",
  "PERTANYAAN",
  "TEMPLATE",
  "SHEET1",
  "DATA",
  "SOAL",
  "QUESTIONS",
  "CHECKLIST",
]);

export interface ParseWorkbookOptions {
  preferredSheetName?: string;
  knownUnitCodes?: Iterable<string>;
}

function isPrimaryQuestionHeader(normalized: string): boolean {
  return (
    HEADER_ALIASES.question.includes(normalized) ||
    normalized.includes("pertanyaan") ||
    normalized.includes("question")
  );
}

function isFallbackQuestionHeader(normalized: string): boolean {
  return HEADER_ALIASES.questionFallback.includes(normalized);
}

function isClauseHeader(normalized: string): boolean {
  if (HEADER_ALIASES.clauseTitle.includes(normalized)) return false;
  if (HEADER_ALIASES.clause.includes(normalized)) return true;
  return /^(?:no\s+)?(?:klausul|clause)(?:\s+.*)?$/.test(normalized);
}

function extractColumnsFromHeaders(
  headers: Array<{ colNumber: number; normalized: string }>,
  questionPredicate: (normalized: string) => boolean
): ColumnMap | null {
  const hasQuestion = headers.some((h) => questionPredicate(h.normalized));
  if (!hasQuestion) return null;

  const hasExplicitCategory = headers.some((h) =>
    HEADER_ALIASES.category.includes(h.normalized)
  );
  const hasExplicitDepartment = headers.some((h) =>
    HEADER_ALIASES.department.includes(h.normalized)
  );
  const hasChild = headers.some((h) => h.normalized === "child");
  const hasColumn2 = headers.some((h) => h.normalized === "column2");

  // Format MASTER QUESTION asli: Column2 = kode unit auditee, Clause = kategori, Child = klausul, Response/Score = opsi vertikal.
  const isLegacyMasterFormat =
    !hasExplicitCategory && !hasExplicitDepartment && hasChild && hasColumn2;

  const map: ColumnMap = {
    isLegacyMasterFormat,
    options: [],
  };

  for (const { colNumber, normalized } of headers) {
    if (!map.question && questionPredicate(normalized)) {
      map.question = colNumber;
      continue;
    }

    if (isLegacyMasterFormat) {
      if (!map.department && normalized === "column2") {
        map.department = colNumber;
        continue;
      }
      if (!map.category && normalized === "clause") {
        map.category = colNumber;
        continue;
      }
      if (!map.clause && normalized === "child") {
        map.clause = colNumber;
        continue;
      }
    } else {
      if (
        !map.category &&
        (HEADER_ALIASES.category.includes(normalized) ||
          (normalized === "column2" && hasExplicitDepartment))
      ) {
        map.category = colNumber;
        continue;
      }
      if (!map.clauseTitle && HEADER_ALIASES.clauseTitle.includes(normalized)) {
        map.clauseTitle = colNumber;
        continue;
      }
      if (!map.clause && isClauseHeader(normalized)) {
        map.clause = colNumber;
        continue;
      }
      if (!map.department && HEADER_ALIASES.department.includes(normalized)) {
        map.department = colNumber;
        continue;
      }
    }

    if (!map.weight && HEADER_ALIASES.weight.includes(normalized)) {
      map.weight = colNumber;
      continue;
    }
    if (
      !map.evidenceGuidance &&
      HEADER_ALIASES.evidenceGuidance.includes(normalized)
    ) {
      map.evidenceGuidance = colNumber;
      continue;
    }
    if (!map.allowNa && HEADER_ALIASES.allowNa.includes(normalized)) {
      map.allowNa = colNumber;
      continue;
    }
    if (!map.response && HEADER_ALIASES.response.includes(normalized)) {
      map.response = colNumber;
      continue;
    }
    if (!map.score && HEADER_ALIASES.score.includes(normalized)) {
      map.score = colNumber;
      continue;
    }

    const optionMatch = normalized.match(
      /^(?:option|opsi|level|pilihan)\s*(\d+)(?:\s+(\d+))?$/
    );
    if (optionMatch) {
      const levelNum = Number(optionMatch[1]);
      const explicitScore = optionMatch[2] ? Number(optionMatch[2]) : null;
      const score =
        explicitScore !== null && Number.isFinite(explicitScore)
          ? explicitScore
          : (DEFAULT_OPTION_SCORES[levelNum - 1] ?? levelNum * 20);
      map.options.push({ index: colNumber, score });
    }
  }

  map.options.sort((a, b) => a.index - b.index);
  return map;
}

function detectColumns(worksheet: ExcelJS.Worksheet): {
  headerRowNumber: number;
  columns: ColumnMap;
} | null {
  const maxScanRows = Math.min(30, worksheet.rowCount);
  const scannedRows: Array<{
    rowNum: number;
    headers: Array<{ colNumber: number; normalized: string }>;
  }> = [];

  for (let rowNum = 1; rowNum <= maxScanRows; rowNum += 1) {
    const row = worksheet.getRow(rowNum);
    const headers: Array<{ colNumber: number; normalized: string }> = [];

    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const normalized = normalizeHeader(cellToString(cell));
      if (normalized) {
        headers.push({ colNumber, normalized });
      }
    });

    if (headers.length > 0) {
      scannedRows.push({ rowNum, headers });
    }

    const primaryMap = extractColumnsFromHeaders(headers, isPrimaryQuestionHeader);
    if (primaryMap) {
      return { headerRowNumber: rowNum, columns: primaryMap };
    }
  }

  // Cadangan: izinkan header kolom soal non-standar selama baris header memuat kolom klausul/kategori.
  for (const { rowNum, headers } of scannedRows) {
    const hasStructureCol = headers.some(
      (h) =>
        isClauseHeader(h.normalized) ||
        HEADER_ALIASES.category.includes(h.normalized)
    );
    if (!hasStructureCol) continue;

    const fallbackMap = extractColumnsFromHeaders(
      headers,
      isFallbackQuestionHeader
    );
    if (fallbackMap) {
      return { headerRowNumber: rowNum, columns: fallbackMap };
    }
  }

  return null;
}

function splitClauseCodeAndTitle(raw: string): { code: string; title: string } {
  const trimmed = raw.trim();
  const numericMatch = trimmed.match(/^(\d+(?:\.\d+)*)\s+(.+)$/);
  if (numericMatch) {
    return {
      code: numericMatch[1]!.trim(),
      title: numericMatch[2]!.trim(),
    };
  }
  const tokenMatch = trimmed.match(/^([A-Za-z0-9._-]+)\*?\s+(.+)$/);
  if (tokenMatch) {
    return {
      code: tokenMatch[1]!.trim(),
      title: tokenMatch[2]!.trim(),
    };
  }
  return {
    code: trimmed,
    title: `Klausul ${trimmed}`,
  };
}

function parseBooleanCell(raw: string): boolean {
  const lower = raw.trim().toLowerCase();
  return lower === "ya" || lower === "yes" || lower === "true" || lower === "1";
}

function parseDepartments(
  raw: string,
  requireExplicitUnit: boolean
): {
  departmentCodes: string[];
  allDepartments: boolean;
} {
  if (!raw.trim()) {
    return {
      departmentCodes: [],
      allDepartments: !requireExplicitUnit,
    };
  }
  const tokens = raw
    .split(/[,;/\n]+/)
    .map((part) => part.trim().toUpperCase())
    .filter(Boolean);

  if (tokens.includes("ALL") || tokens.includes("SEMUA")) {
    return { departmentCodes: [], allDepartments: true };
  }

  if (tokens.length === 0) {
    return {
      departmentCodes: [],
      allDepartments: !requireExplicitUnit,
    };
  }

  return {
    departmentCodes: Array.from(new Set(tokens)),
    allDepartments: false,
  };
}

export function resolveImportTargetUnits(
  row: Pick<ParsedQuestionRow, "departmentCodes" | "allDepartments">,
  unitByCode: ReadonlyMap<string, string>
): {
  allUnits: boolean;
  matchedUnitIds: string[];
  unknownCodes: string[];
} {
  if (row.allDepartments) {
    return { allUnits: true, matchedUnitIds: [], unknownCodes: [] };
  }

  const matchedUnitIds: string[] = [];
  const unknownCodes: string[] = [];

  for (const code of row.departmentCodes) {
    const unitId = unitByCode.get(code.toUpperCase());
    if (unitId) {
      if (!matchedUnitIds.includes(unitId)) {
        matchedUnitIds.push(unitId);
      }
    } else {
      unknownCodes.push(code);
    }
  }

  // Jangan pernah mengubah soal bertarget kode unit tertentu menjadi allUnits = true.
  return {
    allUnits: false,
    matchedUnitIds,
    unknownCodes,
  };
}

function extractVerticalOptions(
  worksheet: ExcelJS.Worksheet,
  startRow: number,
  questionCol: number,
  responseCol: number,
  scoreCol?: number
): ParsedOptionDraft[] {
  const options: ParsedOptionDraft[] = [];
  const maxRow = Math.min(worksheet.rowCount, startRow + 9);

  for (let r = startRow; r <= maxRow; r += 1) {
    const row = worksheet.getRow(r);
    if (r > startRow && cellToString(row.getCell(questionCol))) {
      break;
    }

    const label = cellToString(row.getCell(responseCol));
    if (!label) {
      if (r > startRow) break;
      continue;
    }

    const rawScore = scoreCol ? cellToString(row.getCell(scoreCol)) : "";
    const parsedScore = rawScore ? Number(rawScore.replace(",", ".")) : Number.NaN;
    const score = Number.isFinite(parsedScore)
      ? parsedScore
      : (DEFAULT_OPTION_SCORES[options.length] ?? (options.length + 1) * 20);

    options.push({
      label,
      score,
      sortOrder: options.length + 1,
    });
  }

  return options;
}

function isSectionBannerRow(params: {
  row: ExcelJS.Row;
  rowNum: number;
  questionCol: number;
  columns: ColumnMap;
  questionText: string;
  categoryName: string;
  rawClause: string;
}): boolean {
  const {
    row,
    rowNum,
    questionCol,
    columns,
    questionText,
    categoryName,
    rawClause,
  } = params;

  const qCell = row.getCell(questionCol);
  if (qCell.isMerged) {
    const qMaster = qCell.master;
    if (
      qMaster.fullAddress.row === rowNum &&
      qMaster.fullAddress.col !== questionCol
    ) {
      return true;
    }
    if (
      (columns.clause &&
        row.getCell(columns.clause).master.address === qMaster.address) ||
      (columns.category &&
        row.getCell(columns.category).master.address === qMaster.address)
    ) {
      return true;
    }
  }

  // Tangani baris pemisah bab yang tidak di-merge tetapi teks judulnya diulang di kolom klausul, kategori, dan pertanyaan.
  if (
    rawClause &&
    categoryName &&
    rawClause === questionText &&
    categoryName === questionText
  ) {
    return true;
  }

  return false;
}

function parseSingleWorksheet(params: {
  worksheet: ExcelJS.Worksheet;
  detected: { headerRowNumber: number; columns: ColumnMap };
  fallbackUnitCode: string | null;
  includeSheetNameOnIssues: boolean;
}): {
  totalQuestionRows: number;
  validRows: ParsedQuestionRow[];
  issues: ExcelRowIssue[];
} {
  const { worksheet, detected, fallbackUnitCode, includeSheetNameOnIssues } =
    params;
  const questionCol = detected.columns.question!;
  const { headerRowNumber, columns } = detected;
  const validRows: ParsedQuestionRow[] = [];
  const issues: ExcelRowIssue[] = [];
  let totalQuestionRows = 0;

  for (let rowNum = headerRowNumber + 1; rowNum <= worksheet.rowCount; rowNum += 1) {
    const row = worksheet.getRow(rowNum);
    const questionText = cellToString(row.getCell(questionCol));

    // PRD K3: Hanya baris dengan kolom Question terisi yang dihitung.
    if (!questionText) {
      continue;
    }

    const categoryName = columns.category
      ? cellToString(row.getCell(columns.category))
      : "";
    const rawClause = columns.clause
      ? cellToString(row.getCell(columns.clause))
      : "";

    if (
      isSectionBannerRow({
        row,
        rowNum,
        questionCol,
        columns,
        questionText,
        categoryName,
        rawClause,
      })
    ) {
      continue;
    }

    totalQuestionRows += 1;

    const clauseTitleExplicit = columns.clauseTitle
      ? cellToString(row.getCell(columns.clauseTitle))
      : "";
    const departmentRaw = columns.department
      ? cellToString(row.getCell(columns.department))
      : "";
    const weightRaw = columns.weight
      ? cellToString(row.getCell(columns.weight))
      : "";
    const evidenceGuidance = columns.evidenceGuidance
      ? cellToString(row.getCell(columns.evidenceGuidance)) || null
      : null;
    const allowNa = columns.allowNa
      ? parseBooleanCell(cellToString(row.getCell(columns.allowNa)))
      : false;

    const reasons: string[] = [];
    if (columns.isLegacyMasterFormat && !departmentRaw && !fallbackUnitCode) {
      reasons.push("Kode unit organisasi (Column2) kosong.");
    }
    if (!categoryName) {
      reasons.push("Kategori (Category) kosong.");
    }
    if (!rawClause) {
      reasons.push("Nomor klausul (Clause) kosong.");
    }

    let weight = 1;
    if (weightRaw) {
      const parsedWeight = Number(weightRaw.replace(",", "."));
      if (!Number.isFinite(parsedWeight) || parsedWeight <= 0) {
        reasons.push(`Bobot tidak valid: '${weightRaw}'.`);
      } else {
        weight = parsedWeight;
      }
    }

    const horizontalOptions: ParsedOptionDraft[] = [];
    for (let idx = 0; idx < columns.options.length; idx += 1) {
      const optCol = columns.options[idx];
      if (!optCol) continue;
      const optLabel = cellToString(row.getCell(optCol.index));
      if (optLabel) {
        horizontalOptions.push({
          label: optLabel,
          score: optCol.score,
          sortOrder: idx + 1,
        });
      }
    }

    const extractedOptions =
      horizontalOptions.length > 0
        ? horizontalOptions
        : columns.response
          ? extractVerticalOptions(
              worksheet,
              rowNum,
              questionCol,
              columns.response,
              columns.score
            )
          : [];

    if (extractedOptions.length === 1) {
      reasons.push("Minimal 2 pilihan jawaban diperlukan bila kolom opsi diisi.");
    }

    const options: ParsedOptionDraft[] =
      extractedOptions.length >= 2
        ? extractedOptions
        : DEFAULT_OPTION_LABELS.map((label, idx) => ({
            label,
            score: DEFAULT_OPTION_SCORES[idx] ?? (idx + 1) * 20,
            sortOrder: idx + 1,
          }));

    if (reasons.length > 0) {
      issues.push({
        sheetName: includeSheetNameOnIssues ? worksheet.name : undefined,
        rowNumber: rowNum,
        questionPreview:
          questionText.length > 90
            ? `${questionText.slice(0, 90)}...`
            : questionText,
        reasons,
      });
      continue;
    }

    const splitClause = columns.isLegacyMasterFormat
      ? splitClauseCodeAndTitle(rawClause)
      : { code: rawClause, title: clauseTitleExplicit || `Klausul ${rawClause}` };

    const deptInfo =
      !departmentRaw && fallbackUnitCode
        ? { departmentCodes: [fallbackUnitCode], allDepartments: false }
        : parseDepartments(departmentRaw, columns.isLegacyMasterFormat);

    validRows.push({
      rowNumber: rowNum,
      categoryName,
      clauseCode: splitClause.code,
      clauseTitle: clauseTitleExplicit || splitClause.title,
      questionText,
      departmentCodes: deptInfo.departmentCodes,
      allDepartments: deptInfo.allDepartments,
      weight,
      evidenceGuidance,
      allowNa,
      options,
    });
  }

  return { totalQuestionRows, validRows, issues };
}

export async function parseQuestionWorkbook(
  buffer: ArrayBuffer | Uint8Array,
  options?: string | ParseWorkbookOptions
): Promise<ExcelImportPreview> {
  const opts: ParseWorkbookOptions =
    typeof options === "string" ? { preferredSheetName: options } : (options ?? {});
  const knownUnitSet = new Set(
    Array.from(opts.knownUnitCodes ?? [])
      .map((code) => code.trim().toUpperCase())
      .filter(Boolean)
  );

  const workbook = new ExcelJS.Workbook();
  const data =
    buffer instanceof Uint8Array
      ? Buffer.from(buffer)
      : Buffer.from(new Uint8Array(buffer));
  await workbook.xlsx.load(data as unknown as Parameters<ExcelJS.Xlsx["load"]>[0]);

  if (workbook.worksheets.length === 0) {
    throw new Error("Berkas Excel tidak memiliki lembar kerja.");
  }

  if (opts.preferredSheetName) {
    const preferred = workbook.getWorksheet(opts.preferredSheetName);
    if (!preferred) {
      throw new Error(
        `Lembar kerja '${opts.preferredSheetName}' tidak ditemukan.`
      );
    }
    const detected = detectColumns(preferred);
    if (!detected || detected.columns.question === undefined) {
      throw new Error(
        `Header kolom pertanyaan tidak ditemukan pada lembar '${preferred.name}'.`
      );
    }
    const code = preferred.name.trim().toUpperCase();
    const fallbackUnitCode =
      knownUnitSet.has(code) || !GENERIC_SHEET_NAMES.has(code) ? code : null;
    const result = parseSingleWorksheet({
      worksheet: preferred,
      detected,
      fallbackUnitCode,
      includeSheetNameOnIssues: false,
    });
    return {
      sheetName: preferred.name,
      ...result,
    };
  }

  const masterSheet = workbook.worksheets.find(
    (ws) => ws.name.trim().toUpperCase() === "MASTER QUESTION"
  );
  if (masterSheet) {
    const detected = detectColumns(masterSheet);
    if (!detected || detected.columns.question === undefined) {
      throw new Error(
        `Header kolom 'Question' atau 'Pertanyaan' tidak ditemukan pada lembar '${masterSheet.name}'.`
      );
    }
    const result = parseSingleWorksheet({
      worksheet: masterSheet,
      detected,
      fallbackUnitCode: null,
      includeSheetNameOnIssues: false,
    });
    return {
      sheetName: masterSheet.name,
      ...result,
    };
  }

  const detectedSheets: Array<{
    worksheet: ExcelJS.Worksheet;
    detected: { headerRowNumber: number; columns: ColumnMap };
  }> = [];

  for (const ws of workbook.worksheets) {
    const upperName = ws.name.trim().toUpperCase();
    if (
      workbook.worksheets.length > 1 &&
      NON_QUESTION_SHEET_NAMES.has(upperName)
    ) {
      continue;
    }
    const detected = detectColumns(ws);
    if (detected && detected.columns.question !== undefined) {
      detectedSheets.push({ worksheet: ws, detected });
    }
  }

  if (detectedSheets.length === 0) {
    const firstSheetName = workbook.worksheets[0]?.name ?? "Sheet1";
    throw new Error(
      `Header kolom pertanyaan maupun daftar soal berbasis unit auditee tidak ditemukan pada berkas (lembar pertama: '${firstSheetName}').`
    );
  }

  const isMultiSheet = detectedSheets.length > 1;
  const allValidRows: ParsedQuestionRow[] = [];
  const allIssues: ExcelRowIssue[] = [];
  let totalQuestionRows = 0;

  for (const { worksheet, detected } of detectedSheets) {
    const upperName = worksheet.name.trim().toUpperCase();
    const shouldInferUnitFromSheetName =
      knownUnitSet.has(upperName) ||
      (isMultiSheet && !NON_QUESTION_SHEET_NAMES.has(upperName)) ||
      !GENERIC_SHEET_NAMES.has(upperName);

    const parsed = parseSingleWorksheet({
      worksheet,
      detected,
      fallbackUnitCode: shouldInferUnitFromSheetName ? upperName : null,
      includeSheetNameOnIssues: isMultiSheet,
    });

    totalQuestionRows += parsed.totalQuestionRows;
    allValidRows.push(...parsed.validRows);
    allIssues.push(...parsed.issues);
  }

  const sheetSummaryName = isMultiSheet
    ? `${detectedSheets.length} lembar (${detectedSheets
        .map((s) => s.worksheet.name.trim())
        .join(", ")})`
    : detectedSheets[0]!.worksheet.name;

  return {
    sheetName: sheetSummaryName,
    totalQuestionRows,
    validRows: allValidRows,
    issues: allIssues,
  };
}

export interface ExistingQuestionSnapshot {
  id: string;
  categoryId: string;
  clauseId: string;
  text: string;
  weight: number;
  evidenceGuidance: string | null;
  allowNa: boolean;
  allUnits: boolean;
  targetOrgUnitIds: string[];
  options: Array<{
    label: string;
    score: number;
    sortOrder: number;
  }>;
}

export interface ExcelImportBatchPlan {
  newCategories: Array<{
    id: string;
    standardId: string;
    code: string;
    name: string;
    sortOrder: number;
    createdById: string;
  }>;
  newClauses: Array<{
    id: string;
    standardId: string;
    categoryId: string;
    code: string;
    title: string;
    sortOrder: number;
    createdById: string;
  }>;
  clauseUpdates: Array<{
    id: string;
    title: string;
  }>;
  newQuestions: Array<{
    id: string;
    standardId: string;
    categoryId: string;
    clauseId: string;
    text: string;
    weight: number;
    evidenceGuidance: string | null;
    allowNa: boolean;
    allUnits: boolean;
    sortOrder: number;
    createdById: string;
  }>;
  updatedQuestions: Array<{
    id: string;
    categoryId: string;
    text: string;
    weight: number;
    evidenceGuidance: string | null;
    allowNa: boolean;
    optionsChanged: boolean;
  }>;
  newOptions: Array<{
    id: string;
    questionId: string;
    label: string;
    score: number;
    sortOrder: number;
    createdById: string;
  }>;
  replacementOptions: Array<{
    id: string;
    questionId: string;
    label: string;
    score: number;
    sortOrder: number;
    createdById: string;
  }>;
  newTargets: Array<{
    id: string;
    questionId: string;
    orgUnitId: string;
  }>;
  skippedDuplicateCount: number;
  unknownDepartments: string[];
}

function normalizeQuestionTextForMatch(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

function buildQuestionDedupeKey(
  clauseId: string,
  text: string,
  allUnits: boolean,
  unitIds: readonly string[]
): string {
  const scope = allUnits
    ? "ALL"
    : `UNITS:${Array.from(new Set(unitIds)).sort().join(",")}`;
  return `${clauseId}::${normalizeQuestionTextForMatch(text)}::${scope}`;
}

function areOptionsEqual(
  existing: Array<{ label: string; score: number; sortOrder: number }>,
  incoming: ParsedOptionDraft[]
): boolean {
  if (existing.length !== incoming.length) return false;
  const sortedExisting = [...existing].sort((a, b) => a.sortOrder - b.sortOrder);
  const sortedIncoming = [...incoming].sort((a, b) => a.sortOrder - b.sortOrder);
  return sortedExisting.every((opt, index) => {
    const next = sortedIncoming[index];
    return (
      next !== undefined &&
      opt.label.trim() === next.label.trim() &&
      opt.score === next.score &&
      opt.sortOrder === next.sortOrder
    );
  });
}

/**
 * Menyusun rencana sisip dan pembaruan massal dari baris Excel valid:
 * kategori & klausul sudah ada dipakai ulang (judul klausul diperbarui bila berbeda),
 * soal identik dilewati, dan soal yang berbeda diperbarui.
 */
export function buildExcelImportBatchPlan(params: {
  standardId: string;
  adminId: string;
  validRows: ParsedQuestionRow[];
  existingCategories: Array<{
    id: string;
    name: string;
    code: string;
    sortOrder: number;
  }>;
  existingClauses: Array<{
    id: string;
    code: string;
    title?: string;
    sortOrder: number;
  }>;
  existingQuestions?: ExistingQuestionSnapshot[];
  unitByCode: ReadonlyMap<string, string>;
  generateId: () => string;
}): ExcelImportBatchPlan {
  const {
    standardId,
    adminId,
    validRows,
    existingCategories,
    existingClauses,
    existingQuestions = [],
    unitByCode,
    generateId,
  } = params;

  const categoryByName = new Map(
    existingCategories.map((c) => [c.name.trim().toLowerCase(), c.id])
  );
  const usedCategoryCodes = new Set(
    existingCategories.map((c) => c.code.trim().toUpperCase())
  );
  let nextCategoryOrder =
    existingCategories.reduce((max, c) => Math.max(max, c.sortOrder), 0) + 1;
  let nextCategoryCodeNum = existingCategories.length + 1;

  type ClauseState = {
    id: string;
    title?: string;
    newRef?: ExcelImportBatchPlan["newClauses"][number];
  };
  const clauseStateByCode = new Map<string, ClauseState>(
    existingClauses.map((c) => [
      c.code.trim().toUpperCase(),
      { id: c.id, title: c.title },
    ])
  );
  let nextClauseOrder =
    existingClauses.reduce((max, c) => Math.max(max, c.sortOrder), 0) + 1;

  const unknownUnits = new Set<string>();
  const newCategories: ExcelImportBatchPlan["newCategories"] = [];
  const newClauses: ExcelImportBatchPlan["newClauses"] = [];
  const clauseUpdatesMap = new Map<string, { id: string; title: string }>();
  const newQuestions: ExcelImportBatchPlan["newQuestions"] = [];
  const newOptionsByQuestionId = new Map<
    string,
    ExcelImportBatchPlan["newOptions"]
  >();
  const newTargets: ExcelImportBatchPlan["newTargets"] = [];
  const updatedQuestionsMap = new Map<
    string,
    ExcelImportBatchPlan["updatedQuestions"][number]
  >();
  const replacementOptionsByQuestionId = new Map<
    string,
    ExcelImportBatchPlan["replacementOptions"]
  >();

  type TrackedQuestion =
    | {
        kind: "existing";
        snapshot: ExistingQuestionSnapshot;
      }
    | {
        kind: "new";
        questionRef: ExcelImportBatchPlan["newQuestions"][number];
        options: ParsedOptionDraft[];
      };

  const trackedByKey = new Map<string, TrackedQuestion>();
  for (const existingQ of existingQuestions) {
    const key = buildQuestionDedupeKey(
      existingQ.clauseId,
      existingQ.text,
      existingQ.allUnits,
      existingQ.targetOrgUnitIds
    );
    if (!trackedByKey.has(key)) {
      trackedByKey.set(key, {
        kind: "existing",
        snapshot: {
          ...existingQ,
          options: existingQ.options.map((opt) => ({ ...opt })),
        },
      });
    }
  }

  let skippedDuplicateCount = 0;

  for (let idx = 0; idx < validRows.length; idx += 1) {
    const row = validRows[idx]!;
    const catKey = row.categoryName.trim().toLowerCase();
    let categoryId = categoryByName.get(catKey);
    if (!categoryId) {
      while (usedCategoryCodes.has(`CAT-${nextCategoryCodeNum}`)) {
        nextCategoryCodeNum += 1;
      }
      const slugCode = `CAT-${nextCategoryCodeNum}`;
      usedCategoryCodes.add(slugCode);
      nextCategoryCodeNum += 1;

      categoryId = generateId();
      newCategories.push({
        id: categoryId,
        standardId,
        code: slugCode,
        name: row.categoryName.trim(),
        sortOrder: nextCategoryOrder,
        createdById: adminId,
      });
      categoryByName.set(catKey, categoryId);
      nextCategoryOrder += 1;
    }

    const clauseKey = row.clauseCode.trim().toUpperCase();
    const incomingClauseTitle = row.clauseTitle.trim();
    const placeholderClauseTitle = `Klausul ${row.clauseCode.trim()}`;
    let clauseState = clauseStateByCode.get(clauseKey);
    if (!clauseState) {
      const clauseId = generateId();
      const createdClause = {
        id: clauseId,
        standardId,
        categoryId,
        code: row.clauseCode.trim(),
        title: incomingClauseTitle,
        sortOrder: nextClauseOrder,
        createdById: adminId,
      };
      newClauses.push(createdClause);
      clauseState = {
        id: clauseId,
        title: incomingClauseTitle,
        newRef: createdClause,
      };
      clauseStateByCode.set(clauseKey, clauseState);
      nextClauseOrder += 1;
    } else if (
      incomingClauseTitle &&
      incomingClauseTitle !== placeholderClauseTitle &&
      clauseState.title !== undefined &&
      incomingClauseTitle !== clauseState.title.trim()
    ) {
      clauseState.title = incomingClauseTitle;
      if (clauseState.newRef) {
        clauseState.newRef.title = incomingClauseTitle;
      } else {
        clauseUpdatesMap.set(clauseState.id, {
          id: clauseState.id,
          title: incomingClauseTitle,
        });
      }
    }
    const clauseId = clauseState.id;

    const targetResolution = resolveImportTargetUnits(row, unitByCode);
    for (const code of targetResolution.unknownCodes) {
      unknownUnits.add(code);
    }

    const dedupeKey = buildQuestionDedupeKey(
      clauseId,
      row.questionText,
      targetResolution.allUnits,
      targetResolution.matchedUnitIds
    );
    const existingEntry = trackedByKey.get(dedupeKey);

    if (!existingEntry) {
      const questionId = generateId();
      const questionDraft = {
        id: questionId,
        standardId,
        categoryId,
        clauseId,
        text: row.questionText,
        weight: row.weight,
        evidenceGuidance: row.evidenceGuidance,
        allowNa: row.allowNa,
        allUnits: targetResolution.allUnits,
        sortOrder: newQuestions.length + 1,
        createdById: adminId,
      };
      newQuestions.push(questionDraft);
      newOptionsByQuestionId.set(
        questionId,
        row.options.map((opt) => ({
          id: generateId(),
          questionId,
          label: opt.label,
          score: opt.score,
          sortOrder: opt.sortOrder,
          createdById: adminId,
        }))
      );

      if (!targetResolution.allUnits && targetResolution.matchedUnitIds.length > 0) {
        for (const orgUnitId of targetResolution.matchedUnitIds) {
          newTargets.push({
            id: generateId(),
            questionId,
            orgUnitId,
          });
        }
      }

      trackedByKey.set(dedupeKey, {
        kind: "new",
        questionRef: questionDraft,
        options: row.options.map((opt) => ({ ...opt })),
      });
      continue;
    }

    if (existingEntry.kind === "existing") {
      const snap = existingEntry.snapshot;
      const sameCategory = snap.categoryId === categoryId;
      const sameText = snap.text.trim() === row.questionText.trim();
      const sameWeight = snap.weight === row.weight;
      const sameGuidance =
        (snap.evidenceGuidance ?? null) === (row.evidenceGuidance ?? null);
      const sameAllowNa = snap.allowNa === row.allowNa;
      const sameOptions = areOptionsEqual(snap.options, row.options);

      if (
        sameCategory &&
        sameText &&
        sameWeight &&
        sameGuidance &&
        sameAllowNa &&
        sameOptions
      ) {
        skippedDuplicateCount += 1;
        continue;
      }

      snap.categoryId = categoryId;
      snap.text = row.questionText;
      snap.weight = row.weight;
      snap.evidenceGuidance = row.evidenceGuidance;
      snap.allowNa = row.allowNa;
      if (!sameOptions) {
        snap.options = row.options.map((opt) => ({ ...opt }));
        replacementOptionsByQuestionId.set(
          snap.id,
          row.options.map((opt) => ({
            id: generateId(),
            questionId: snap.id,
            label: opt.label,
            score: opt.score,
            sortOrder: opt.sortOrder,
            createdById: adminId,
          }))
        );
      }

      const prevUpdate = updatedQuestionsMap.get(snap.id);
      updatedQuestionsMap.set(snap.id, {
        id: snap.id,
        categoryId,
        text: row.questionText,
        weight: row.weight,
        evidenceGuidance: row.evidenceGuidance,
        allowNa: row.allowNa,
        optionsChanged: Boolean(prevUpdate?.optionsChanged) || !sameOptions,
      });
      continue;
    }

    const qRef = existingEntry.questionRef;
    const sameNewCategory = qRef.categoryId === categoryId;
    const sameNewText = qRef.text.trim() === row.questionText.trim();
    const sameNewWeight = qRef.weight === row.weight;
    const sameNewGuidance =
      (qRef.evidenceGuidance ?? null) === (row.evidenceGuidance ?? null);
    const sameNewAllowNa = qRef.allowNa === row.allowNa;
    const sameNewOptions = areOptionsEqual(existingEntry.options, row.options);

    if (
      sameNewCategory &&
      sameNewText &&
      sameNewWeight &&
      sameNewGuidance &&
      sameNewAllowNa &&
      sameNewOptions
    ) {
      skippedDuplicateCount += 1;
      continue;
    }

    qRef.categoryId = categoryId;
    qRef.text = row.questionText;
    qRef.weight = row.weight;
    qRef.evidenceGuidance = row.evidenceGuidance;
    qRef.allowNa = row.allowNa;
    if (!sameNewOptions) {
      existingEntry.options = row.options.map((opt) => ({ ...opt }));
      newOptionsByQuestionId.set(
        qRef.id,
        row.options.map((opt) => ({
          id: generateId(),
          questionId: qRef.id,
          label: opt.label,
          score: opt.score,
          sortOrder: opt.sortOrder,
          createdById: adminId,
        }))
      );
    }
  }

  const newOptions = Array.from(newOptionsByQuestionId.values()).flat();
  const replacementOptions = Array.from(
    replacementOptionsByQuestionId.values()
  ).flat();

  return {
    newCategories,
    newClauses,
    clauseUpdates: Array.from(clauseUpdatesMap.values()),
    newQuestions,
    updatedQuestions: Array.from(updatedQuestionsMap.values()),
    newOptions,
    replacementOptions,
    newTargets,
    skippedDuplicateCount,
    unknownDepartments: Array.from(unknownUnits),
  };
}

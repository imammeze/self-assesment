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
  category: ["category", "kategori", "aspect", "aspek"],
  clause: ["clause", "klausul", "no klausul", "clause code", "kode klausul"],
  clauseTitle: [
    "clause title",
    "judul klausul",
    "sub clause",
    "subclause",
    "requirement",
    "persyaratan",
  ],
  question: ["question", "pertanyaan", "audit question", "pertanyaan audit"],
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
    "evidence",
    "bukti",
  ],
  allowNa: ["allow na", "allow n a", "boleh na", "boleh n a", "na"],
  response: ["response", "jawaban", "opsi jawaban"],
  score: ["score", "skor", "nilai"],
};

function detectColumns(worksheet: ExcelJS.Worksheet): {
  headerRowNumber: number;
  columns: ColumnMap;
} | null {
  const maxScanRows = Math.min(20, worksheet.rowCount);

  for (let rowNum = 1; rowNum <= maxScanRows; rowNum += 1) {
    const row = worksheet.getRow(rowNum);
    const headers: Array<{ colNumber: number; normalized: string }> = [];

    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const normalized = normalizeHeader(cellToString(cell));
      if (normalized) {
        headers.push({ colNumber, normalized });
      }
    });

    const hasQuestion = headers.some((h) =>
      HEADER_ALIASES.question.includes(h.normalized)
    );
    if (!hasQuestion) continue;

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
      if (!map.question && HEADER_ALIASES.question.includes(normalized)) {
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
        if (!map.clause && HEADER_ALIASES.clause.includes(normalized)) {
          map.clause = colNumber;
          continue;
        }
        if (!map.clauseTitle && HEADER_ALIASES.clauseTitle.includes(normalized)) {
          map.clauseTitle = colNumber;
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
    return { headerRowNumber: rowNum, columns: map };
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

export async function parseQuestionWorkbook(
  buffer: ArrayBuffer | Uint8Array,
  preferredSheetName?: string
): Promise<ExcelImportPreview> {
  const workbook = new ExcelJS.Workbook();
  const data =
    buffer instanceof Uint8Array
      ? Buffer.from(buffer)
      : Buffer.from(new Uint8Array(buffer));
  await workbook.xlsx.load(data as unknown as Parameters<ExcelJS.Xlsx["load"]>[0]);

  const worksheet =
    (preferredSheetName ? workbook.getWorksheet(preferredSheetName) : undefined) ??
    workbook.worksheets.find(
      (ws) => ws.name.trim().toUpperCase() === "MASTER QUESTION"
    ) ??
    workbook.worksheets[0];

  if (!worksheet) {
    throw new Error("Berkas Excel tidak memiliki lembar kerja.");
  }

  const detected = detectColumns(worksheet);
  if (!detected || detected.columns.question === undefined) {
    throw new Error(
      `Header kolom 'Question' atau 'Pertanyaan' tidak ditemukan pada lembar '${worksheet.name}'.`
    );
  }

  const questionCol = detected.columns.question;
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

    totalQuestionRows += 1;

    const categoryName = columns.category
      ? cellToString(row.getCell(columns.category))
      : "";
    const rawClause = columns.clause
      ? cellToString(row.getCell(columns.clause))
      : "";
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
    if (columns.isLegacyMasterFormat && !departmentRaw) {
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

    const deptInfo = parseDepartments(departmentRaw, columns.isLegacyMasterFormat);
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

  return {
    sheetName: worksheet.name,
    totalQuestionRows,
    validRows,
    issues,
  };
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
  newOptions: Array<{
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
  unknownDepartments: string[];
}

/**
 * Menyusun rencana sisip massal dari baris Excel valid agar impor berjalan dengan
 * beberapa kueri batch dan tidak melebihi batas waktu transaksi interaktif Prisma.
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
    sortOrder: number;
  }>;
  unitByCode: ReadonlyMap<string, string>;
  generateId: () => string;
}): ExcelImportBatchPlan {
  const {
    standardId,
    adminId,
    validRows,
    existingCategories,
    existingClauses,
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

  const clauseByCode = new Map(
    existingClauses.map((c) => [c.code.trim().toUpperCase(), c.id])
  );
  let nextClauseOrder =
    existingClauses.reduce((max, c) => Math.max(max, c.sortOrder), 0) + 1;

  const unknownUnits = new Set<string>();
  const newCategories: ExcelImportBatchPlan["newCategories"] = [];
  const newClauses: ExcelImportBatchPlan["newClauses"] = [];
  const newQuestions: ExcelImportBatchPlan["newQuestions"] = [];
  const newOptions: ExcelImportBatchPlan["newOptions"] = [];
  const newTargets: ExcelImportBatchPlan["newTargets"] = [];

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
    let clauseId = clauseByCode.get(clauseKey);
    if (!clauseId) {
      clauseId = generateId();
      newClauses.push({
        id: clauseId,
        standardId,
        categoryId,
        code: row.clauseCode.trim(),
        title: row.clauseTitle.trim(),
        sortOrder: nextClauseOrder,
        createdById: adminId,
      });
      clauseByCode.set(clauseKey, clauseId);
      nextClauseOrder += 1;
    }

    const targetResolution = resolveImportTargetUnits(row, unitByCode);
    for (const code of targetResolution.unknownCodes) {
      unknownUnits.add(code);
    }

    const questionId = generateId();
    newQuestions.push({
      id: questionId,
      standardId,
      categoryId,
      clauseId,
      text: row.questionText,
      weight: row.weight,
      evidenceGuidance: row.evidenceGuidance,
      allowNa: row.allowNa,
      allUnits: targetResolution.allUnits,
      sortOrder: idx + 1,
      createdById: adminId,
    });

    for (const opt of row.options) {
      newOptions.push({
        id: generateId(),
        questionId,
        label: opt.label,
        score: opt.score,
        sortOrder: opt.sortOrder,
        createdById: adminId,
      });
    }

    if (!targetResolution.allUnits && targetResolution.matchedUnitIds.length > 0) {
      for (const orgUnitId of targetResolution.matchedUnitIds) {
        newTargets.push({
          id: generateId(),
          questionId,
          orgUnitId,
        });
      }
    }
  }

  return {
    newCategories,
    newClauses,
    newQuestions,
    newOptions,
    newTargets,
    unknownDepartments: Array.from(unknownUnits),
  };
}

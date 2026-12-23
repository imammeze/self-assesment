export const DEFAULT_OPTION_SCORES = [10, 40, 60, 80, 100] as const;

export const DEFAULT_OPTION_LABELS = [
  "Belum memiliki pemahaman atau penerapan formal terhadap persyaratan ini.",
  "Penerapan masih bersifat informal dan belum didokumentasikan secara konsisten.",
  "Persyaratan telah diterapkan dan didokumentasikan secara berkala.",
  "Penerapan didukung evaluasi data dan perbaikan berkelanjutan.",
  "Penerapan telah terintegrasi penuh, ditinjau berkala, dan menjadi acuan unit kerja.",
] as const;

export interface ParsedOptionDraft {
  label: string;
  score: number;
  sortOrder: number;
}

export interface ParsedQuestionRow {
  rowNumber: number;
  categoryName: string;
  clauseCode: string;
  clauseTitle: string;
  questionText: string;
  departmentCodes: string[];
  allDepartments: boolean;
  weight: number;
  evidenceGuidance: string | null;
  allowNa: boolean;
  options: ParsedOptionDraft[];
}

export interface ExcelRowIssue {
  sheetName?: string;
  rowNumber: number;
  questionPreview: string;
  reasons: string[];
}

export interface ExcelImportSummary {
  newCategoriesCount: number;
  newClausesCount: number;
  updatedClausesCount: number;
  newQuestionsCount: number;
  updatedQuestionsCount: number;
  skippedDuplicateCount: number;
}

export interface ExcelImportPreview {
  sheetName: string;
  totalQuestionRows: number;
  validRows: ParsedQuestionRow[];
  issues: ExcelRowIssue[];
  importSummary?: ExcelImportSummary;
}

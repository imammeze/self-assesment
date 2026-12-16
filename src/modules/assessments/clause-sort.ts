const NUMERIC_CLAUSE_RE = /^(\d+(?:\.\d+)*)(.*)$/;

interface ParsedClauseCode {
  isNumeric: boolean;
  segments: number[];
  suffix: string;
  raw: string;
}

function parseClauseCode(code: string): ParsedClauseCode {
  const trimmed = code.trim();
  const match = NUMERIC_CLAUSE_RE.exec(trimmed);
  if (!match) {
    return {
      isNumeric: false,
      segments: [],
      suffix: trimmed,
      raw: trimmed,
    };
  }

  const rawSegments = match[1] ?? "";
  const rawSuffix = match[2] ?? "";

  return {
    isNumeric: true,
    segments: rawSegments
      .split(".")
      .filter((part) => part.length > 0)
      .map((part) => Number(part)),
    suffix: rawSuffix.trim(),
    raw: trimmed,
  };
}

/**
 * Bandingkan dua kode klausul secara natural per segmen angka (mis. 7.3 < 7.3.2 < 7.4, 8.9 < 8.10).
 * Kode non-angka (seperti CoI) selalu ditempatkan di akhir setelah seluruh klausul bernomor.
 */
export function compareClauseCode(a: string, b: string): number {
  const parsedA = parseClauseCode(a);
  const parsedB = parseClauseCode(b);

  if (parsedA.isNumeric !== parsedB.isNumeric) {
    return parsedA.isNumeric ? -1 : 1;
  }

  if (parsedA.isNumeric && parsedB.isNumeric) {
    const sharedLen = Math.min(parsedA.segments.length, parsedB.segments.length);
    for (let i = 0; i < sharedLen; i += 1) {
      const segA = parsedA.segments[i] ?? 0;
      const segB = parsedB.segments[i] ?? 0;
      if (segA !== segB) {
        return segA - segB;
      }
    }

    if (parsedA.segments.length !== parsedB.segments.length) {
      return parsedA.segments.length - parsedB.segments.length;
    }

    const suffixCmp = parsedA.suffix.localeCompare(parsedB.suffix, "id", {
      numeric: true,
      sensitivity: "base",
    });
    if (suffixCmp !== 0) {
      return suffixCmp;
    }
  }

  return parsedA.raw.localeCompare(parsedB.raw, "id", {
    numeric: true,
    sensitivity: "base",
  });
}

export interface ClauseSortableQuestion {
  categoryOrder: number;
  clauseCode: string;
  sortOrder: number;
}

export function compareAssessmentQuestionOrder(
  a: ClauseSortableQuestion,
  b: ClauseSortableQuestion
): number {
  if (a.categoryOrder !== b.categoryOrder) {
    return a.categoryOrder - b.categoryOrder;
  }

  const clauseCmp = compareClauseCode(a.clauseCode, b.clauseCode);
  if (clauseCmp !== 0) {
    return clauseCmp;
  }

  return a.sortOrder - b.sortOrder;
}

export function sortAssessmentQuestions<T extends ClauseSortableQuestion>(
  questions: readonly T[]
): T[] {
  return [...questions].sort(compareAssessmentQuestionOrder);
}

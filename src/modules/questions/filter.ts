import type { Prisma } from "@prisma/client";

export interface QuestionFilter {
  standardId?: string;
  categoryId?: string;
  clauseId?: string;
  orgUnitId?: string;
  status?: "ACTIVE" | "ARCHIVED" | "ALL";
  q?: string;
  page?: number;
  pageSize?: number;
}

export function buildQuestionFilterWhere(
  filter: QuestionFilter
): Prisma.QuestionWhereInput {
  const search = filter.q?.trim();

  return {
    ...(filter.standardId ? { standardId: filter.standardId } : {}),
    ...(filter.categoryId ? { categoryId: filter.categoryId } : {}),
    ...(filter.clauseId ? { clauseId: filter.clauseId } : {}),
    ...(filter.status && filter.status !== "ALL"
      ? { status: filter.status }
      : {}),
    ...(filter.orgUnitId
      ? {
          OR: [
            { allUnits: true },
            { targets: { some: { orgUnitId: filter.orgUnitId } } },
          ],
        }
      : {}),
    ...(search
      ? {
          AND: [
            {
              OR: [
                { text: { contains: search, mode: "insensitive" } },
                { clause: { code: { contains: search, mode: "insensitive" } } },
                {
                  evidenceGuidance: {
                    contains: search,
                    mode: "insensitive",
                  },
                },
              ],
            },
          ],
        }
      : {}),
  };
}

export function getQuestionDeleteBlockReason(
  snapshotsCount: number
): string | null {
  if (snapshotsCount > 0) {
    return `Pertanyaan tidak dapat dihapus karena sudah dipakai pada ${snapshotsCount} snapshot assessment. Gunakan Arsipkan sebagai gantinya.`;
  }
  return null;
}

export function partitionQuestionsForDelete<
  T extends { id: string; snapshotsCount: number },
>(rows: readonly T[]): { deletableIds: string[]; usedIds: string[] } {
  const deletableIds: string[] = [];
  const usedIds: string[] = [];
  for (const row of rows) {
    if (row.snapshotsCount > 0) {
      usedIds.push(row.id);
    } else {
      deletableIds.push(row.id);
    }
  }
  return { deletableIds, usedIds };
}

export function detectStandardByFilename<
  T extends { id: string; code: string; name: string },
>(filename: string, standards: readonly T[]): T | null {
  const normalized = filename
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
  if (!normalized) return null;

  const matches: T[] = [];
  for (const std of standards) {
    const codeTokens = std.code
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, " ")
      .trim();
    const compactCode = std.code.toUpperCase().replace(/[^A-Z0-9]+/g, "");
    const numberMatch = /\d{4,5}/.exec(std.code);
    const stdNumber = numberMatch ? numberMatch[0] : null;

    const padded = ` ${normalized} `;
    const matchedCode =
      (codeTokens && padded.includes(` ${codeTokens} `)) ||
      (compactCode && padded.includes(` ${compactCode} `));
    const matchedNumber = Boolean(
      stdNumber && padded.includes(` ${stdNumber} `)
    );

    if (matchedCode || matchedNumber) {
      matches.push(std);
    }
  }

  return matches.length === 1 ? (matches[0] ?? null) : null;
}

export function getStandardDeleteBlockReason(counts: {
  categoriesCount: number;
  clausesCount: number;
  questionsCount: number;
  assessmentsCount: number;
  periodStandardsCount: number;
}): string | null {
  const parts: string[] = [];
  if (counts.categoriesCount > 0) parts.push(`${counts.categoriesCount} kategori`);
  if (counts.clausesCount > 0) parts.push(`${counts.clausesCount} klausul`);
  if (counts.questionsCount > 0) parts.push(`${counts.questionsCount} pertanyaan`);
  if (counts.assessmentsCount > 0) parts.push(`${counts.assessmentsCount} assessment`);
  if (counts.periodStandardsCount > 0) {
    parts.push(`${counts.periodStandardsCount} periode audit`);
  }

  if (parts.length === 0) {
    return null;
  }

  return `Standar ini tidak dapat dihapus karena masih terkait dengan ${parts.join(", ")}. Gunakan tombol Nonaktifkan standar.`;
}

export function getCategoryDeleteBlockReason(counts: {
  clausesCount: number;
  questionsCount: number;
}): string | null {
  const parts: string[] = [];
  if (counts.clausesCount > 0) parts.push(`${counts.clausesCount} klausul`);
  if (counts.questionsCount > 0) parts.push(`${counts.questionsCount} pertanyaan`);

  if (parts.length === 0) {
    return null;
  }

  return `Kategori ini tidak dapat dihapus karena masih memiliki ${parts.join(" dan ")}. Gunakan tombol Arsipkan atau hapus/pindahkan isinya terlebih dahulu.`;
}

export function getClauseDeleteBlockReason(counts: {
  childrenCount: number;
  questionsCount: number;
}): string | null {
  const parts: string[] = [];
  if (counts.childrenCount > 0) parts.push(`${counts.childrenCount} sub-klausul`);
  if (counts.questionsCount > 0) parts.push(`${counts.questionsCount} pertanyaan`);

  if (parts.length === 0) {
    return null;
  }

  return `Klausul ini tidak dapat dihapus karena masih dipakai oleh ${parts.join(" dan ")}. Gunakan tombol Arsipkan.`;
}

export function partitionClausesForDelete<
  T extends { id: string; childrenCount: number; questionsCount: number },
>(rows: readonly T[]): { deletableIds: string[]; usedIds: string[] } {
  const deletableIds: string[] = [];
  const usedIds: string[] = [];

  for (const row of rows) {
    if (row.childrenCount === 0 && row.questionsCount === 0) {
      deletableIds.push(row.id);
    } else {
      usedIds.push(row.id);
    }
  }

  return { deletableIds, usedIds };
}

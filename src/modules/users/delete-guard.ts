export interface UserDeleteUsageCounts {
  auditorAssignmentsCount: number;
  answersCount: number;
  evidencesCount: number;
  findingsCount: number;
  findingProgressCount: number;
}

export function getUserDeleteBlockReason(input: {
  targetUserId: string;
  currentAdminId: string;
  isTargetActiveAdmin: boolean;
  activeAdminCount: number;
  counts: UserDeleteUsageCounts;
}): string | null {
  if (input.targetUserId === input.currentAdminId) {
    return "Anda tidak dapat menghapus akun yang sedang Anda gunakan.";
  }

  if (input.isTargetActiveAdmin && input.activeAdminCount <= 1) {
    return "Akun ini adalah satu-satunya Admin aktif yang tersisa sehingga tidak dapat dihapus.";
  }

  const parts: string[] = [];
  if (input.counts.auditorAssignmentsCount > 0) {
    parts.push(`${input.counts.auditorAssignmentsCount} penugasan auditor`);
  }
  if (input.counts.answersCount > 0) {
    parts.push(`${input.counts.answersCount} jawaban atau tinjauan assessment`);
  }
  if (input.counts.evidencesCount > 0) {
    parts.push(`${input.counts.evidencesCount} berkas atau tautan evidence`);
  }
  if (input.counts.findingsCount > 0) {
    parts.push(`${input.counts.findingsCount} temuan atau verifikasi temuan`);
  }
  if (input.counts.findingProgressCount > 0) {
    parts.push(
      `${input.counts.findingProgressCount} catatan tindak lanjut temuan`
    );
  }

  if (parts.length > 0) {
    return `Akun tidak dapat dihapus karena masih memiliki riwayat ${parts.join(", ")}. Gunakan tombol Nonaktifkan agar jejak audit tetap terjaga.`;
  }

  return null;
}

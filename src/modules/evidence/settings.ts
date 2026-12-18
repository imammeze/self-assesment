export const DEFAULT_MAX_EVIDENCE_FILE_SIZE_MB = 20;
export const MIN_EVIDENCE_FILE_SIZE_MB = 1;
export const MAX_EVIDENCE_FILE_SIZE_MB = 100;

export function parseMaxEvidenceFileSizeMb(
  rawValue: string | null | undefined
): number {
  const parsed = Number(rawValue ?? DEFAULT_MAX_EVIDENCE_FILE_SIZE_MB);
  if (
    !Number.isFinite(parsed) ||
    parsed < MIN_EVIDENCE_FILE_SIZE_MB ||
    parsed > MAX_EVIDENCE_FILE_SIZE_MB
  ) {
    return DEFAULT_MAX_EVIDENCE_FILE_SIZE_MB;
  }
  return Math.floor(parsed);
}

export interface DetectedFileType {
  mimeType: string;
  extension: string;
}

function startsWithBytes(buf: Uint8Array, signature: number[]): boolean {
  if (buf.length < signature.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (buf[i] !== signature[i]) return false;
  }
  return true;
}

// PRD 6.4 & AGENTS.md 5.4: Validasi tipe berkas evidence dari magic bytes, bukan hanya ekstensi atau header klien.
export function detectAllowedEvidenceType(
  buffer: Uint8Array,
  originalFilename: string
): DetectedFileType | null {
  const lowerExt = originalFilename.toLowerCase().split(".").pop() ?? "";

  // PDF: %PDF-
  if (startsWithBytes(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return { mimeType: "application/pdf", extension: "pdf" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (startsWithBytes(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { mimeType: "image/png", extension: "png" };
  }

  // JPEG: FF D8 FF
  if (startsWithBytes(buffer, [0xff, 0xd8, 0xff])) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    startsWithBytes(buffer, [0x52, 0x49, 0x46, 0x46]) &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { mimeType: "image/webp", extension: "webp" };
  }

  // ZIP-based Office Open XML (DOCX, XLSX, PPTX): PK\x03\x04
  if (startsWithBytes(buffer, [0x50, 0x4b, 0x03, 0x04])) {
    if (lowerExt === "xlsx") {
      return {
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        extension: "xlsx",
      };
    }
    if (lowerExt === "docx") {
      return {
        mimeType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        extension: "docx",
      };
    }
    if (lowerExt === "pptx") {
      return {
        mimeType:
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        extension: "pptx",
      };
    }
    return null;
  }

  // Legacy Office binary (DOC, XLS): D0 CF 11 E0 A1 B1 1A E1
  if (startsWithBytes(buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) {
    if (lowerExt === "xls") {
      return { mimeType: "application/vnd.ms-excel", extension: "xls" };
    }
    if (lowerExt === "doc") {
      return { mimeType: "application/msword", extension: "doc" };
    }
    return null;
  }

  return null;
}

export function isPreviewableMime(mimeType: string | null | undefined): boolean {
  if (!mimeType) return false;
  return (
    mimeType === "application/pdf" ||
    mimeType === "image/png" ||
    mimeType === "image/jpeg" ||
    mimeType === "image/webp"
  );
}

const ALLOWED_EXTENSIONS_BY_MIME: Readonly<Record<string, readonly string[]>> = {
  "application/pdf": ["pdf"],
  "image/png": ["png"],
  "image/jpeg": ["jpg", "jpeg"],
  "image/webp": ["webp"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["xlsx"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [
    "docx",
  ],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": [
    "pptx",
  ],
  "application/vnd.ms-excel": ["xls"],
  "application/msword": ["doc"],
};

export function isAllowedEvidenceExtension(filename: string): boolean {
  const lowerExt = filename.toLowerCase().split(".").pop() ?? "";
  return Object.values(ALLOWED_EXTENSIONS_BY_MIME).some((exts) =>
    exts.includes(lowerExt)
  );
}

export function getExpectedMimeForFilename(filename: string): string | null {
  const lowerExt = filename.toLowerCase().split(".").pop() ?? "";
  for (const [mimeType, exts] of Object.entries(ALLOWED_EXTENSIONS_BY_MIME)) {
    if (exts.includes(lowerExt)) {
      return mimeType;
    }
  }
  return null;
}

export function isFilenameCompatibleWithMime(
  filename: string,
  mimeType: string
): boolean {
  const lowerExt = filename.toLowerCase().split(".").pop() ?? "";
  const allowed = ALLOWED_EXTENSIONS_BY_MIME[mimeType];
  return Boolean(allowed && allowed.includes(lowerExt));
}

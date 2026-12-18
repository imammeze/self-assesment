import zlib from "node:zlib";
import { sanitizeDisplayFilename } from "@/lib/format";
import { detectAllowedEvidenceType, type DetectedFileType } from "./magic-bytes";

export type PreparedEvidenceResult =
  | {
      ok: true;
      buffer: Buffer;
      detected: DetectedFileType;
      originalName: string;
    }
  | { ok: false; error: string };

export async function gunzipWithLimit(
  compressed: Buffer,
  maxOutputBytes: number
): Promise<Buffer> {
  if (compressed.length < 2 || compressed[0] !== 0x1f || compressed[1] !== 0x8b) {
    throw new Error("INVALID_GZIP_HEADER");
  }

  return new Promise<Buffer>((resolve, reject) => {
    const gunzip = zlib.createGunzip();
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    let settled = false;

    const failWith = (err: Error) => {
      if (settled) return;
      settled = true;
      gunzip.destroy();
      reject(err);
    };

    gunzip.on("data", (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > maxOutputBytes) {
        failWith(new Error("DECOMPRESSED_TOO_LARGE"));
        return;
      }
      chunks.push(chunk);
    });

    gunzip.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks, totalBytes));
    });

    gunzip.on("error", (err) => {
      failWith(err);
    });

    gunzip.end(compressed);
  });
}

export async function extractEvidenceFilePayload(
  formData: FormData,
  maxBytes: number,
  emptyMessage: string
): Promise<PreparedEvidenceResult> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: emptyMessage };
  }

  const maxMb = Math.round(maxBytes / (1024 * 1024));
  if (file.size > maxBytes) {
    return {
      ok: false,
      error: `Ukuran berkas melebihi batas maksimum ${maxMb} MB.`,
    };
  }

  const rawBuffer = Buffer.from(await file.arrayBuffer());
  const encoding = String(formData.get("contentEncoding") ?? "identity")
    .trim()
    .toLowerCase();
  const submittedName = String(formData.get("originalName") ?? "").trim();
  const rawName = submittedName || file.name;

  let buffer: Buffer;
  if (encoding === "gzip") {
    try {
      buffer = await gunzipWithLimit(rawBuffer, maxBytes);
    } catch (err) {
      if (err instanceof Error && err.message === "DECOMPRESSED_TOO_LARGE") {
        return {
          ok: false,
          error: `Ukuran berkas setelah dibuka melebihi batas maksimum ${maxMb} MB.`,
        };
      }
      return { ok: false, error: "Berkas terkompresi tidak valid atau rusak." };
    }
  } else {
    buffer = rawBuffer;
  }

  const detected = detectAllowedEvidenceType(buffer, rawName);
  if (!detected) {
    return {
      ok: false,
      error:
        "Tipe berkas tidak diizinkan atau isi berkas tidak cocok dengan ekstensinya. Format yang diterima: PDF, PNG, JPG, WebP, DOCX, XLSX, PPTX, DOC, XLS.",
    };
  }

  return {
    ok: true,
    buffer,
    detected,
    originalName: sanitizeDisplayFilename(rawName),
  };
}

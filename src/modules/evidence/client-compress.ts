import type { ActionResult } from "@/lib/action-result";
import type { PresignedUploadRequestResult } from "./actions";

const MAX_IMAGE_DIMENSION = 1920;
// Sisakan ruang di bawah batas payload 4,5 MB Vercel untuk overhead multipart dan metadata Server Action.
export const DIRECT_SERVER_ACTION_MAX_BYTES = Math.floor(3.5 * 1024 * 1024);

export interface PreparedClientUpload {
  file: File;
  originalName: string;
  encoding: "identity" | "gzip";
  fileHash: string | null;
}

function replaceFileExtension(filename: string, nextExt: string): string {
  const dotIdx = filename.lastIndexOf(".");
  if (dotIdx <= 0) return `${filename}.${nextExt}`;
  return `${filename.slice(0, dotIdx)}.${nextExt}`;
}

function isRasterImageFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    file.type === "image/jpeg" ||
    file.type === "image/png" ||
    file.type === "image/webp" ||
    lower.endsWith(".jpg") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".png") ||
    lower.endsWith(".webp")
  );
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function compressImageInBrowser(file: File): Promise<File | null> {
  if (
    typeof document === "undefined" ||
    typeof createImageBitmap !== "function"
  ) {
    return null;
  }

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(
      1,
      MAX_IMAGE_DIMENSION / Math.max(bitmap.width, bitmap.height)
    );
    const targetWidth = Math.max(1, Math.round(bitmap.width * scale));
    const targetHeight = Math.max(1, Math.round(bitmap.height * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.drawImage(bitmap, 0, 0, targetWidth, targetHeight);

    const isJpeg =
      file.type === "image/jpeg" ||
      file.name.toLowerCase().endsWith(".jpg") ||
      file.name.toLowerCase().endsWith(".jpeg");

    const targetMime = isJpeg ? "image/jpeg" : "image/webp";
    const targetExt = isJpeg ? "jpg" : "webp";
    const quality = isJpeg ? 0.82 : 0.84;

    const blob = await canvasToBlob(canvas, targetMime, quality);
    if (!blob || blob.size === 0 || blob.size >= file.size) {
      return null;
    }

    const compressedName = replaceFileExtension(file.name, targetExt);
    return new File([blob], compressedName, {
      type: targetMime,
      lastModified: file.lastModified,
    });
  } catch {
    return null;
  } finally {
    bitmap?.close();
  }
}

async function gzipFileInBrowser(file: File): Promise<File | null> {
  if (typeof CompressionStream === "undefined") {
    return null;
  }

  try {
    const compressedStream = file
      .stream()
      .pipeThrough(new CompressionStream("gzip"));
    const compressedBuffer = await new Response(compressedStream).arrayBuffer();
    if (
      compressedBuffer.byteLength === 0 ||
      compressedBuffer.byteLength >= file.size * 0.98
    ) {
      return null;
    }
    return new File([compressedBuffer], file.name, {
      type: "application/gzip",
      lastModified: file.lastModified,
    });
  } catch {
    return null;
  }
}

export async function computeBrowserSha256(file: File): Promise<string | null> {
  if (
    typeof globalThis.crypto === "undefined" ||
    !globalThis.crypto.subtle
  ) {
    return null;
  }
  try {
    const digest = await globalThis.crypto.subtle.digest(
      "SHA-256",
      await file.arrayBuffer()
    );
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

async function prepareBaseUploadFile(file: File): Promise<{
  baseFile: File;
  isCompressedImage: boolean;
}> {
  if (isRasterImageFile(file)) {
    const compressedImage = await compressImageInBrowser(file);
    if (compressedImage) {
      return { baseFile: compressedImage, isCompressedImage: true };
    }
    return { baseFile: file, isCompressedImage: true };
  }
  return { baseFile: file, isCompressedImage: false };
}

// Mengompresi berkas secara senyap di latar browser sebelum dikirim ke server (gambar via canvas, dokumen lain via gzip transfer).
export async function prepareEvidenceUpload(
  file: File
): Promise<PreparedClientUpload> {
  const { baseFile, isCompressedImage } = await prepareBaseUploadFile(file);
  const fileHash = await computeBrowserSha256(baseFile);

  if (isCompressedImage) {
    return {
      file: baseFile,
      originalName: baseFile.name,
      encoding: "identity",
      fileHash,
    };
  }

  const gzipped = await gzipFileInBrowser(baseFile);
  if (gzipped) {
    return {
      file: gzipped,
      originalName: baseFile.name,
      encoding: "gzip",
      fileHash,
    };
  }

  return {
    file: baseFile,
    originalName: baseFile.name,
    encoding: "identity",
    fileHash,
  };
}

function buildFormDataWithFields(extraFields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(extraFields)) {
    fd.append(key, value);
  }
  return fd;
}

export interface PresignedUploadHandlers {
  targetType: "answer" | "finding";
  targetId: string;
  requestUploadUrl: (input: {
    targetType: "answer" | "finding";
    targetId: string;
    originalName: string;
    sizeBytes: number;
    fileHash: string | null;
  }) => Promise<ActionResult<PresignedUploadRequestResult>>;
  finalizeUpload: (input: {
    targetType: "answer" | "finding";
    targetId: string;
    stagingKey: string;
    originalName: string;
    description?: string;
  }) => Promise<ActionResult<{ id: string; originalName: string }>>;
}

// Mengecek SHA-256 sebelum mengirim biner; jika sudah tersedia di server, langsung memakai referensi storage yang ada.
export async function uploadEvidenceWithDedup(input: {
  file: File;
  extraFields: Record<string, string>;
  checkHash: (args: {
    fileHash: string;
    originalName: string;
  }) => Promise<ActionResult<{ exists: boolean }>>;
  upload: (
    formData: FormData
  ) => Promise<ActionResult<{ id: string; originalName: string }>>;
  presigned?: PresignedUploadHandlers;
}): Promise<ActionResult<{ id: string; originalName: string }>> {
  const { baseFile, isCompressedImage } = await prepareBaseUploadFile(input.file);
  const fileHash = await computeBrowserSha256(baseFile);

  const tryDedupAttach = async (): Promise<
    ActionResult<{ id: string; originalName: string }> | null
  > => {
    if (!fileHash) return null;
    const dedupFd = buildFormDataWithFields(input.extraFields);
    dedupFd.append("fileHash", fileHash);
    dedupFd.append("originalName", baseFile.name);

    const dedupUploadRes = await input.upload(dedupFd);
    if (dedupUploadRes.ok) {
      return dedupUploadRes;
    }
    if (dedupUploadRes.error !== "EVIDENCE_MISSING_REUPLOAD") {
      return dedupUploadRes;
    }
    return null;
  };

  if (fileHash) {
    const checkRes = await input
      .checkHash({ fileHash, originalName: baseFile.name })
      .catch(() => null);

    if (checkRes?.ok && checkRes.data.exists) {
      const dedupResult = await tryDedupAttach();
      if (dedupResult) return dedupResult;
    }
  }

  const gzipped = !isCompressedImage
    ? await gzipFileInBrowser(baseFile)
    : null;
  const payloadFile = gzipped ?? baseFile;
  const encoding = gzipped ? "gzip" : "identity";

  if (
    payloadFile.size > DIRECT_SERVER_ACTION_MAX_BYTES &&
    input.presigned
  ) {
    const reqRes = await input.presigned.requestUploadUrl({
      targetType: input.presigned.targetType,
      targetId: input.presigned.targetId,
      originalName: baseFile.name,
      sizeBytes: baseFile.size,
      fileHash,
    });

    if (!reqRes.ok) {
      return reqRes;
    }

    if (reqRes.data.mode === "dedup") {
      const dedupResult = await tryDedupAttach();
      if (dedupResult) return dedupResult;
    }

    if (reqRes.data.mode === "presigned") {
      let putRes: Response;
      try {
        putRes = await fetch(reqRes.data.uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": reqRes.data.contentType,
          },
          body: baseFile,
        });
      } catch {
        return {
          ok: false,
          error:
            "Gagal terhubung ke penyimpanan objek untuk mengunggah berkas besar.",
        };
      }

      if (!putRes.ok) {
        return {
          ok: false,
          error:
            "Gagal mengunggah berkas ke penyimpanan objek. Periksa ukuran berkas atau konfigurasi CORS bucket.",
        };
      }

      return input.presigned.finalizeUpload({
        targetType: input.presigned.targetType,
        targetId: input.presigned.targetId,
        stagingKey: reqRes.data.stagingKey,
        originalName: baseFile.name,
        description: input.extraFields.description,
      });
    }
  }

  const fullFd = buildFormDataWithFields(input.extraFields);
  if (fileHash) {
    fullFd.append("fileHash", fileHash);
  }
  fullFd.append("file", payloadFile);
  fullFd.append("originalName", baseFile.name);
  fullFd.append("contentEncoding", encoding);
  return input.upload(fullFd);
}

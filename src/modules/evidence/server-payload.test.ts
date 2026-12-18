import zlib from "node:zlib";
import { describe, expect, it } from "vitest";
import { extractEvidenceFilePayload, gunzipWithLimit } from "./server-payload";

describe("evidence server decompression & validation", () => {
  it("mendekompresi payload gzip dan memvalidasi magic bytes berkas asli", async () => {
    const pdfBytes = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");
    const gzipped = zlib.gzipSync(pdfBytes);

    const fd = new FormData();
    fd.append("file", new File([gzipped], "laporan.pdf", { type: "application/gzip" }));
    fd.append("originalName", "laporan.pdf");
    fd.append("contentEncoding", "gzip");

    const result = await extractEvidenceFilePayload(
      fd,
      5 * 1024 * 1024,
      "Pilih berkas."
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.buffer.equals(pdfBytes)).toBe(true);
      expect(result.detected).toEqual({
        mimeType: "application/pdf",
        extension: "pdf",
      });
      expect(result.originalName).toBe("laporan.pdf");
    }
  });

  it("menolak gzip bomb jika hasil dekompresi melampaui maxBytes", async () => {
    const oversizedPayload = Buffer.alloc(1024 * 200, 0x41);
    const smallGzip = zlib.gzipSync(oversizedPayload);
    expect(smallGzip.length).toBeLessThan(10 * 1024);

    await expect(gunzipWithLimit(smallGzip, 100 * 1024)).rejects.toThrow(
      "DECOMPRESSED_TOO_LARGE"
    );

    const fd = new FormData();
    fd.append("file", new File([smallGzip], "bom.pdf", { type: "application/gzip" }));
    fd.append("originalName", "bom.pdf");
    fd.append("contentEncoding", "gzip");

    const result = await extractEvidenceFilePayload(
      fd,
      100 * 1024,
      "Pilih berkas."
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/batas maksimum/i);
    }
  });

  it("tetap menolak berkas terlarang (.exe/.html) walau dibungkus gzip dengan ekstensi .pdf", async () => {
    const exeBytes = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
    const gzippedExe = zlib.gzipSync(exeBytes);

    const fd = new FormData();
    fd.append("file", new File([gzippedExe], "palsu.pdf", { type: "application/gzip" }));
    fd.append("originalName", "palsu.pdf");
    fd.append("contentEncoding", "gzip");

    const result = await extractEvidenceFilePayload(
      fd,
      5 * 1024 * 1024,
      "Pilih berkas."
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toMatch(/Tipe berkas tidak diizinkan/i);
    }
  });
});

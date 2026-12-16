import { describe, expect, it } from "vitest";
import { detectAllowedEvidenceType } from "./magic-bytes";

describe("detectAllowedEvidenceType (AGENTS.md 5.4)", () => {
  it("mengenali berkas PDF dari magic bytes %PDF-", () => {
    const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    expect(detectAllowedEvidenceType(pdf, "kebijakan.pdf")).toEqual({
      mimeType: "application/pdf",
      extension: "pdf",
    });
  });

  it("mengenali PNG dan JPEG dari magic bytes", () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(detectAllowedEvidenceType(png, "bukti.png")?.mimeType).toBe("image/png");

    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    expect(detectAllowedEvidenceType(jpg, "foto.jpg")?.mimeType).toBe("image/jpeg");
  });

  it("mengenali XLSX dan DOCX berformat ZIP bila ekstensi sesuai", () => {
    const zipHeader = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
    expect(detectAllowedEvidenceType(zipHeader, "rekap.xlsx")?.extension).toBe("xlsx");
    expect(detectAllowedEvidenceType(zipHeader, "sop.docx")?.extension).toBe("docx");
    expect(detectAllowedEvidenceType(zipHeader, "arsip.zip")).toBeNull();
  });

  it("menolak HTML, skrip, atau executable walau ekstensi diubah menjadi .pdf", () => {
    const html = new TextEncoder().encode("<html><script>alert(1)</script></html>");
    expect(detectAllowedEvidenceType(html, "palsu.pdf")).toBeNull();

    const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]);
    expect(detectAllowedEvidenceType(exe, "dokumen.pdf")).toBeNull();
  });
});

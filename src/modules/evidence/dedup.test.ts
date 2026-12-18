import { describe, expect, it } from "vitest";
import {
  buildContentAddressedStorageKey,
  computeBufferSha256,
  filterUnreferencedKeys,
} from "./dedup";
import {
  isAllowedEvidenceExtension,
  isFilenameCompatibleWithMime,
} from "./magic-bytes";

describe("evidence SHA-256 deduplication helpers", () => {
  it("menghasilkan hash SHA-256 deterministik dan storageKey terpadu per isi berkas", () => {
    const bufA = Buffer.from("%PDF-1.7\nIsi dokumen sama");
    const bufB = Buffer.from("%PDF-1.7\nIsi dokumen sama");
    const bufC = Buffer.from("%PDF-1.7\nIsi dokumen beda");

    const hashA = computeBufferSha256(bufA);
    const hashB = computeBufferSha256(bufB);
    const hashC = computeBufferSha256(bufC);

    expect(hashA).toHaveLength(64);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashC);
    expect(buildContentAddressedStorageKey(hashA, "pdf")).toBe(
      `objects/${hashA.slice(0, 2)}/${hashA}.pdf`
    );
  });

  it("hanya menghapus storageKey yang sudah tidak direferensikan baris Evidence mana pun", () => {
    expect(
      filterUnreferencedKeys(
        ["objects/aa/file1.pdf", "objects/bb/file2.pdf", "objects/aa/file1.pdf"],
        ["objects/aa/file1.pdf"]
      )
    ).toEqual(["objects/bb/file2.pdf"]);

    expect(
      filterUnreferencedKeys(["objects/aa/file1.pdf"], [])
    ).toEqual(["objects/aa/file1.pdf"]);
  });

  it("memvalidasi kecocokan ekstensi nama berkas dengan MIME hasil deduplikasi", () => {
    expect(isAllowedEvidenceExtension("sop-anti-suap.pdf")).toBe(true);
    expect(isAllowedEvidenceExtension("script.exe")).toBe(false);

    expect(isFilenameCompatibleWithMime("sop.pdf", "application/pdf")).toBe(true);
    expect(isFilenameCompatibleWithMime("palsu.exe", "application/pdf")).toBe(
      false
    );
    expect(isFilenameCompatibleWithMime("foto.jpeg", "image/jpeg")).toBe(true);
  });
});

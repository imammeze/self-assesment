import crypto from "node:crypto";
import { Readable } from "node:stream";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { S3StorageDriver } from "./s3-driver";

const mockSend = vi.fn();

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: vi.fn(async (_client, command, opts) => {
    const input = (command as { input: Record<string, unknown> }).input;
    const action = command instanceof PutObjectCommand ? "put" : "get";
    return `https://example.storage.supabase.co/storage/v1/s3/${String(input.Bucket)}/${String(input.Key)}?action=${action}&exp=${String(opts?.expiresIn ?? "")}`;
  }),
}));

describe("S3StorageDriver", () => {
  const validConfig = {
    endpoint: "https://proj.storage.supabase.co/storage/v1/s3",
    region: "ap-southeast-1",
    bucket: "evidence-bucket",
    accessKeyId: "test-key",
    secretAccessKey: "test-secret",
  };

  beforeEach(() => {
    mockSend.mockReset();
    vi.spyOn(S3Client.prototype, "send").mockImplementation(mockSend);
  });

  it("menolak operasi bila konfigurasi S3 belum lengkap", async () => {
    const driver = new S3StorageDriver({
      ...validConfig,
      endpoint: "",
    });

    await expect(
      driver.putObject({
        key: "objects/aa/sample.pdf",
        body: Buffer.from("%PDF-1.7"),
        contentType: "application/pdf",
      })
    ).rejects.toThrow(/Konfigurasi penyimpanan S3 belum lengkap/i);
  });

  it("menolak kunci penyimpanan yang mengandung path traversal", async () => {
    const driver = new S3StorageDriver(validConfig);

    await expect(driver.exists("../secret.txt")).rejects.toThrow(
      /Kunci penyimpanan S3 tidak valid/i
    );
  });

  it("mengembalikan false pada exists bila S3 mengembalikan 404 NotFound", async () => {
    mockSend.mockRejectedValueOnce({
      name: "NotFound",
      $metadata: { httpStatusCode: 404 },
    });

    const driver = new S3StorageDriver(validConfig);
    const result = await driver.exists("objects/aa/missing.pdf");

    expect(result).toBe(false);
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(mockSend.mock.calls[0]?.[0]).toBeInstanceOf(HeadObjectCommand);
  });

  it("menghasilkan presigned PUT dan GET URL dengan key ternormalisasi", async () => {
    const driver = new S3StorageDriver(validConfig);

    const putUrl = await driver.createPresignedPutUrl({
      key: "/staging/abc.pdf",
      contentType: "application/pdf",
      expiresInSeconds: 120,
    });
    expect(putUrl).toContain("evidence-bucket/staging/abc.pdf?action=put&exp=120");

    const getUrl = await driver.createPresignedGetUrl({
      key: "objects/ab/file.pdf",
      responseContentType: "application/pdf",
      responseContentDisposition: 'inline; filename="file.pdf"',
      expiresInSeconds: 60,
    });
    expect(getUrl).toContain("evidence-bucket/objects/ab/file.pdf?action=get&exp=60");
  });

  it("memeriksa header bytes, ukuran, dan SHA-256 melalui inspectObject serta membatasi ukuran berlebih", async () => {
    const payload = Buffer.from("%PDF-1.7\nIsi dokumen uji S3");
    const expectedHash = crypto.createHash("sha256").update(payload).digest("hex");

    mockSend.mockResolvedValueOnce({
      ContentLength: payload.length,
      Body: Readable.from([payload.subarray(0, 8), payload.subarray(8)]),
    });

    const driver = new S3StorageDriver(validConfig);
    const inspected = await driver.inspectObject("staging/test.pdf", 1024 * 1024);

    expect(mockSend.mock.calls[0]?.[0]).toBeInstanceOf(GetObjectCommand);
    expect(inspected).not.toBeNull();
    expect(inspected?.tooLarge).toBe(false);
    if (inspected && !inspected.tooLarge) {
      expect(inspected.sizeBytes).toBe(payload.length);
      expect(inspected.sha256Hex).toBe(expectedHash);
      expect(Buffer.from(inspected.headerBytes).toString("utf8")).toContain("%PDF-1.7");
    }

    mockSend.mockResolvedValueOnce({
      ContentLength: 5 * 1024 * 1024,
      Body: Readable.from([Buffer.from("%PDF-1.7")]),
    });

    const tooLarge = await driver.inspectObject("staging/big.pdf", 1024);
    expect(tooLarge).toEqual({
      tooLarge: true,
      sizeBytes: 5 * 1024 * 1024,
    });
  });

  it("menyalin objek staging ke kunci akhir lalu menghapus objek staging via promoteObject", async () => {
    mockSend.mockResolvedValue({});
    const driver = new S3StorageDriver(validConfig);

    await driver.promoteObject("staging/uuid.pdf", "objects/ab/hash.pdf");

    expect(mockSend).toHaveBeenCalledTimes(2);
    expect(mockSend.mock.calls[0]?.[0]).toBeInstanceOf(CopyObjectCommand);
    expect(mockSend.mock.calls[1]?.[0]).toBeInstanceOf(DeleteObjectCommand);
  });
});

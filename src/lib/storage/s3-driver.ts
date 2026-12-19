import crypto from "node:crypto";
import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type {
  StorageDriver,
  StorageObjectInspection,
  StoragePresignedGetInput,
  StoragePresignedPutInput,
  StoragePutInput,
} from "./types";

export interface S3StorageConfig {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle?: boolean;
}

const INSPECTION_HEADER_BYTES = 64;

function normalizeS3Key(key: string): string {
  const normalized = key.replace(/\\/g, "/").replace(/^\/+/, "");
  if (
    !normalized ||
    normalized.includes("..") ||
    normalized.includes("\0")
  ) {
    throw new Error("Kunci penyimpanan S3 tidak valid.");
  }
  return normalized;
}

function encodeCopySource(bucket: string, key: string): string {
  const encodedKey = key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${bucket}/${encodedKey}`;
}

function isS3NotFoundError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const candidate = err as {
    name?: string;
    Code?: string;
    $metadata?: { httpStatusCode?: number };
  };
  return (
    candidate.$metadata?.httpStatusCode === 404 ||
    candidate.name === "NotFound" ||
    candidate.name === "NoSuchKey" ||
    candidate.Code === "NoSuchKey"
  );
}

// Driver S3-compatible (termasuk Supabase Storage S3 API) menggunakan forcePathStyle agar kompatibel di luar AWS standar.
export class S3StorageDriver implements StorageDriver {
  private readonly config: S3StorageConfig;
  private client: S3Client | null = null;

  constructor(config: S3StorageConfig) {
    this.config = config;
  }

  private ensureConfigured(): void {
    if (
      !this.config.endpoint ||
      !this.config.bucket ||
      !this.config.accessKeyId ||
      !this.config.secretAccessKey
    ) {
      throw new Error(
        "Konfigurasi penyimpanan S3 belum lengkap. Lengkapi S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, dan S3_SECRET_ACCESS_KEY."
      );
    }
  }

  private getClient(): S3Client {
    this.ensureConfigured();
    if (!this.client) {
      this.client = new S3Client({
        endpoint: this.config.endpoint,
        region: this.config.region || "ap-southeast-1",
        forcePathStyle: this.config.forcePathStyle ?? true,
        credentials: {
          accessKeyId: this.config.accessKeyId,
          secretAccessKey: this.config.secretAccessKey,
        },
      });
    }
    return this.client;
  }

  async putObject(input: StoragePutInput): Promise<void> {
    const client = this.getClient();
    const key = normalizeS3Key(input.key);
    await client.send(
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        Body: input.body,
        ContentType: input.contentType,
      })
    );
  }

  async getObject(key: string): Promise<Buffer> {
    const client = this.getClient();
    const safeKey = normalizeS3Key(key);
    const response = await client.send(
      new GetObjectCommand({
        Bucket: this.config.bucket,
        Key: safeKey,
      })
    );
    if (!response.Body) {
      throw new Error("Objek penyimpanan kosong atau tidak ditemukan.");
    }
    const bytes = await response.Body.transformToByteArray();
    return Buffer.from(bytes);
  }

  async exists(key: string): Promise<boolean> {
    const client = this.getClient();
    const safeKey = normalizeS3Key(key);
    try {
      await client.send(
        new HeadObjectCommand({
          Bucket: this.config.bucket,
          Key: safeKey,
        })
      );
      return true;
    } catch (err) {
      if (isS3NotFoundError(err)) {
        return false;
      }
      throw err;
    }
  }

  async deleteObject(key: string): Promise<void> {
    const client = this.getClient();
    const safeKey = normalizeS3Key(key);
    try {
      await client.send(
        new DeleteObjectCommand({
          Bucket: this.config.bucket,
          Key: safeKey,
        })
      );
    } catch (err) {
      if (!isS3NotFoundError(err)) {
        throw err;
      }
    }
  }

  async createPresignedPutUrl(
    input: StoragePresignedPutInput
  ): Promise<string> {
    const client = this.getClient();
    const safeKey = normalizeS3Key(input.key);
    return getSignedUrl(
      client,
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: safeKey,
        ContentType: input.contentType,
      }),
      { expiresIn: input.expiresInSeconds ?? 120 }
    );
  }

  async createPresignedGetUrl(
    input: StoragePresignedGetInput
  ): Promise<string> {
    const client = this.getClient();
    const safeKey = normalizeS3Key(input.key);
    return getSignedUrl(
      client,
      new GetObjectCommand({
        Bucket: this.config.bucket,
        Key: safeKey,
        ResponseContentType: input.responseContentType,
        ResponseContentDisposition: input.responseContentDisposition,
      }),
      { expiresIn: input.expiresInSeconds ?? 60 }
    );
  }

  async inspectObject(
    key: string,
    maxBytes?: number
  ): Promise<StorageObjectInspection | null> {
    const client = this.getClient();
    const safeKey = normalizeS3Key(key);

    try {
      const response = await client.send(
        new GetObjectCommand({
          Bucket: this.config.bucket,
          Key: safeKey,
        })
      );

      if (
        maxBytes !== undefined &&
        response.ContentLength !== undefined &&
        response.ContentLength > maxBytes
      ) {
        return {
          tooLarge: true,
          sizeBytes: response.ContentLength,
        };
      }

      if (!response.Body) {
        return null;
      }

      const hash = crypto.createHash("sha256");
      const headerChunks: Uint8Array[] = [];
      let headerLen = 0;
      let sizeBytes = 0;

      const stream = response.Body as AsyncIterable<Uint8Array>;
      for await (const chunk of stream) {
        const bytes =
          chunk instanceof Uint8Array ? chunk : Buffer.from(chunk);
        sizeBytes += bytes.byteLength;

        if (maxBytes !== undefined && sizeBytes > maxBytes) {
          return {
            tooLarge: true,
            sizeBytes,
          };
        }

        hash.update(bytes);
        if (headerLen < INSPECTION_HEADER_BYTES) {
          const needed = INSPECTION_HEADER_BYTES - headerLen;
          headerChunks.push(bytes.subarray(0, needed));
          headerLen += Math.min(needed, bytes.byteLength);
        }
      }

      const headerBytes = Buffer.concat(headerChunks.map((c) => Buffer.from(c)));
      return {
        tooLarge: false,
        sizeBytes,
        headerBytes,
        sha256Hex: hash.digest("hex"),
      };
    } catch (err) {
      if (isS3NotFoundError(err)) {
        return null;
      }
      throw err;
    }
  }

  async promoteObject(sourceKey: string, targetKey: string): Promise<void> {
    const client = this.getClient();
    const safeSource = normalizeS3Key(sourceKey);
    const safeTarget = normalizeS3Key(targetKey);

    if (safeSource === safeTarget) return;

    await client.send(
      new CopyObjectCommand({
        Bucket: this.config.bucket,
        CopySource: encodeCopySource(this.config.bucket, safeSource),
        Key: safeTarget,
      })
    );
    await this.deleteObject(safeSource);
  }
}

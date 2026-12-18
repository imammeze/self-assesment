import crypto from "node:crypto";
import { db } from "@/lib/db";
import { getStorageDriver } from "@/lib/storage";
import { isFilenameCompatibleWithMime } from "./magic-bytes";

export interface ReusableEvidenceObject {
  storageKey: string;
  fileHash: string;
  mimeType: string;
  sizeBytes: number;
}

export function computeBufferSha256(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

export function buildContentAddressedStorageKey(
  fileHash: string,
  extension: string
): string {
  return `objects/${fileHash.slice(0, 2)}/${fileHash}.${extension}`;
}

export function filterUnreferencedKeys(
  candidateKeys: readonly string[],
  referencedKeys: readonly string[]
): string[] {
  const uniqueCandidates = Array.from(new Set(candidateKeys.filter(Boolean)));
  if (uniqueCandidates.length === 0) return [];
  const activeSet = new Set(referencedKeys.filter(Boolean));
  return uniqueCandidates.filter((key) => !activeSet.has(key));
}

export async function findReusableEvidenceObject(
  fileHash: string,
  originalName: string
): Promise<ReusableEvidenceObject | null> {
  const matches = await db.evidence.findMany({
    where: {
      type: "FILE",
      fileHash,
      storageKey: { not: null },
      mimeType: { not: null },
      sizeBytes: { not: null },
    },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: {
      storageKey: true,
      mimeType: true,
      sizeBytes: true,
    },
  });

  if (matches.length === 0) return null;

  const storage = getStorageDriver();
  for (const row of matches) {
    if (!row.storageKey || !row.mimeType || row.sizeBytes === null) {
      continue;
    }
    if (!isFilenameCompatibleWithMime(originalName, row.mimeType)) {
      continue;
    }
    const existsOnDisk = await storage.exists(row.storageKey);
    if (existsOnDisk) {
      return {
        storageKey: row.storageKey,
        fileHash,
        mimeType: row.mimeType,
        sizeBytes: row.sizeBytes,
      };
    }
  }

  return null;
}

export async function deleteUnreferencedStorageKeys(
  keys: readonly string[]
): Promise<void> {
  const uniqueKeys = Array.from(new Set(keys.filter(Boolean)));
  if (uniqueKeys.length === 0) return;

  const stillReferenced = await db.evidence.findMany({
    where: { storageKey: { in: uniqueKeys } },
    select: { storageKey: true },
  });

  const keysToDelete = filterUnreferencedKeys(
    uniqueKeys,
    stillReferenced
      .map((r) => r.storageKey)
      .filter((k): k is string => Boolean(k))
  );

  if (keysToDelete.length === 0) return;

  const storage = getStorageDriver();
  await Promise.all(
    keysToDelete.map((key) => storage.deleteObject(key).catch(() => undefined))
  );
}

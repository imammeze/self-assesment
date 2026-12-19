import { getEnv } from "@/lib/env";
import { LocalStorageDriver } from "./local-driver";
import { S3StorageDriver } from "./s3-driver";
import type { StorageDriver } from "./types";

let cachedDriver: StorageDriver | null = null;

export function getStorageDriver(): StorageDriver {
  if (cachedDriver) {
    return cachedDriver;
  }

  const env = getEnv();
  if (env.STORAGE_DRIVER === "s3") {
    cachedDriver = new S3StorageDriver({
      endpoint: env.S3_ENDPOINT ?? "",
      region: env.S3_REGION,
      bucket: env.S3_BUCKET ?? "",
      accessKeyId: env.S3_ACCESS_KEY_ID ?? "",
      secretAccessKey: env.S3_SECRET_ACCESS_KEY ?? "",
    });
    return cachedDriver;
  }

  cachedDriver = new LocalStorageDriver(env.STORAGE_LOCAL_DIR);
  return cachedDriver;
}

export type {
  StorageDriver,
  StorageObjectInspection,
  StoragePresignedGetInput,
  StoragePresignedPutInput,
  StoragePutInput,
} from "./types";

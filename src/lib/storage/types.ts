export interface StoragePutInput {
  key: string;
  body: Buffer;
  contentType: string;
}

export interface StoragePresignedPutInput {
  key: string;
  contentType: string;
  expiresInSeconds?: number;
}

export interface StoragePresignedGetInput {
  key: string;
  responseContentType?: string;
  responseContentDisposition?: string;
  expiresInSeconds?: number;
}

export type StorageObjectInspection =
  | {
      tooLarge: true;
      sizeBytes: number;
    }
  | {
      tooLarge: false;
      sizeBytes: number;
      headerBytes: Uint8Array;
      sha256Hex: string;
    };

export interface StorageDriver {
  putObject(input: StoragePutInput): Promise<void>;
  getObject(key: string): Promise<Buffer>;
  exists(key: string): Promise<boolean>;
  deleteObject(key: string): Promise<void>;
  createPresignedPutUrl?(input: StoragePresignedPutInput): Promise<string>;
  createPresignedGetUrl?(input: StoragePresignedGetInput): Promise<string>;
  inspectObject?(
    key: string,
    maxBytes?: number
  ): Promise<StorageObjectInspection | null>;
  promoteObject?(sourceKey: string, targetKey: string): Promise<void>;
}

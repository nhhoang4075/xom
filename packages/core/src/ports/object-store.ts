export interface ObjectMeta {
  contentType: string;
  sizeBytes: number;
}

export interface SignedGetOptions {
  contentType: string;
  contentDisposition: string;
  ttlSeconds: number;
}

export interface SignedGet {
  url: string;
  expiresAt: Date;
}

export interface PutObjectOptions {
  contentType: string;
  cacheControl?: string;
}

export interface ObjectStore {
  presignPut(
    key: string,
    contentType: string,
    maxBytes: number,
    ttlSeconds: number,
  ): Promise<{ url: string; headers: Record<string, string> }>;

  presignPutExact?(
    key: string,
    contentType: string,
    sizeBytes: number,
    ttlSeconds: number,
  ): Promise<{ url: string; headers: Record<string, string> }>;

  presignGet(key: string, options: SignedGetOptions): Promise<SignedGet>;

  head(key: string): Promise<ObjectMeta | null>;

  readHead(key: string, maxBytes: number): Promise<Uint8Array | null>;

  put?(key: string, body: Uint8Array, options: PutObjectOptions): Promise<void>;

  delete(key: string): Promise<void>;
}

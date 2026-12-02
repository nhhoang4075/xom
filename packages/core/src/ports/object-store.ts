export interface ObjectMeta {
  contentType: string;
  sizeBytes: number;
}

export interface ObjectStore {
  presignPut(
    key: string,
    contentType: string,
    maxBytes: number,
    ttlSeconds: number,
  ): Promise<{ url: string; headers: Record<string, string> }>;

  head(key: string): Promise<ObjectMeta | null>;

  delete(key: string): Promise<void>;
}

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Clock } from "@xom/core/ports/clock";
import type {
  ObjectMeta,
  ObjectStore,
  PutObjectOptions,
  SignedGet,
  SignedGetOptions,
} from "@xom/core/ports/object-store";
import { wallClock } from "#src/clock/wall-clock.ts";
import { assertSafeKey } from "#src/object-store/disk.ts";

export interface R2ObjectStoreOptions {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  endpoint?: string;
  clock?: Clock;
  client?: S3Client;
}

export function r2Endpoint(options: Pick<R2ObjectStoreOptions, "accountId" | "endpoint">): string {
  return (options.endpoint ?? `https://${options.accountId}.r2.cloudflarestorage.com`).replace(/\/$/, "");
}

function errorCodes(err: unknown): (string | undefined)[] {
  const value = err as { name?: string; Code?: string; code?: string };
  return [value?.name, value?.Code, value?.code];
}

function isNotFound(err: unknown): boolean {
  return errorCodes(err).some((code) => code === "NotFound" || code === "NoSuchKey");
}

function isInvalidRange(err: unknown): boolean {
  return (
    (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode === 416 ||
    errorCodes(err).includes("InvalidRange")
  );
}

export class R2ObjectStore implements ObjectStore {
  readonly bucket: string;
  readonly endpoint: string;
  private readonly client: S3Client;
  private readonly clock: Clock;

  constructor(options: R2ObjectStoreOptions) {
    this.bucket = options.bucket;
    this.endpoint = r2Endpoint(options);
    this.clock = options.clock ?? wallClock;
    this.client =
      options.client ??
      new S3Client({
        region: "auto",
        endpoint: this.endpoint,
        forcePathStyle: true,
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
        credentials: {
          accessKeyId: options.accessKeyId,
          secretAccessKey: options.secretAccessKey,
        },
      });
  }

  async presignPut(
    key: string,
    contentType: string,
    _maxBytes: number,
    ttlSeconds: number,
  ): Promise<{ url: string; headers: Record<string, string> }> {
    assertSafeKey(key);
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: ttlSeconds,
      signableHeaders: new Set(["content-type"]),
    });
    return {
      url,
      headers: {
        "Content-Type": contentType,
      },
    };
  }

  async presignPutExact(key: string, contentType: string, sizeBytes: number, ttlSeconds: number) {
    assertSafeKey(key);
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: contentType,
      ContentLength: sizeBytes,
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: ttlSeconds,
      signableHeaders: new Set(["content-type", "content-length"]),
    });
    return { url, headers: { "Content-Type": contentType } };
  }

  async presignGet(key: string, options: SignedGetOptions): Promise<SignedGet> {
    assertSafeKey(key);
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ResponseContentType: options.contentType,
      ResponseContentDisposition: options.contentDisposition,
    });
    const url = await getSignedUrl(this.client, command, { expiresIn: options.ttlSeconds });
    const expiresAt = new Date(this.clock.now().getTime() + options.ttlSeconds * 1000);
    return { url, expiresAt };
  }

  async head(key: string): Promise<ObjectMeta | null> {
    try {
      assertSafeKey(key);
    } catch {
      return null;
    }
    try {
      const res = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
      return {
        contentType: res.ContentType ?? "application/octet-stream",
        sizeBytes: res.ContentLength ?? 0,
      };
    } catch (err) {
      if (isNotFound(err)) return null;
      throw err;
    }
  }

  async readHead(key: string, maxBytes: number): Promise<Uint8Array | null> {
    if (!Number.isInteger(maxBytes) || maxBytes <= 0) throw new Error(`Invalid maxBytes: ${maxBytes}`);
    try {
      assertSafeKey(key);
    } catch {
      return null;
    }
    try {
      const res = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Range: `bytes=0-${maxBytes - 1}`,
        }),
      );
      if (!res.Body) return new Uint8Array(0);
      const bytes = await res.Body.transformToByteArray();
      return bytes.subarray(0, maxBytes);
    } catch (err) {
      if (isNotFound(err)) return null;
      if (isInvalidRange(err)) return new Uint8Array(0);
      throw err;
    }
  }

  async put(key: string, body: Uint8Array, options: PutObjectOptions): Promise<void> {
    assertSafeKey(key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: options.contentType,
        ...(options.cacheControl ? { CacheControl: options.cacheControl } : {}),
      }),
    );
  }

  async delete(key: string): Promise<void> {
    assertSafeKey(key);
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: key,
        }),
      );
    } catch (err) {
      if (isNotFound(err)) return;
      throw err;
    }
  }
}

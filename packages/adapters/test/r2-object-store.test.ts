import { describe, expect, test } from "bun:test";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { Clock } from "@xom/core/ports/clock";
import { createObjectStore, createR2ObjectStore, FakeClock, R2ObjectStore, wallClock } from "#src/index.ts";
import { testObjectStoreContract } from "./object-store-contract.ts";

interface StoredObject {
  data: Uint8Array;
  contentType: string;
  cacheControl?: string;
}

function createMockR2Store(clock: Clock = wallClock) {
  const objects = new Map<string, StoredObject>();
  const sent: unknown[] = [];

  const client = new S3Client({
    region: "auto",
    endpoint: "https://acct-test.r2.cloudflarestorage.com",
    forcePathStyle: true,
    credentials: {
      accessKeyId: "test-access-key-id",
      secretAccessKey: "test-secret-access-key-0123456789abcdef",
    },
  });

  client.send = (async (command: unknown) => {
    sent.push(command);
    if (command instanceof PutObjectCommand) {
      const key = command.input.Key as string;
      const body = command.input.Body;
      const data =
        body instanceof Uint8Array ? new Uint8Array(body) : Buffer.from(typeof body === "string" ? body : "");
      objects.set(key, {
        data,
        contentType: command.input.ContentType ?? "application/octet-stream",
        cacheControl: command.input.CacheControl,
      });
      return {};
    }
    if (command instanceof HeadObjectCommand) {
      const key = command.input.Key as string;
      const item = objects.get(key);
      if (!item) {
        const err = new Error("NotFound") as Error & { $metadata?: { httpStatusCode: number } };
        err.name = "NotFound";
        err.$metadata = { httpStatusCode: 404 };
        throw err;
      }
      return {
        ContentType: item.contentType,
        ContentLength: item.data.byteLength,
      };
    }
    if (command instanceof GetObjectCommand) {
      const key = command.input.Key as string;
      const item = objects.get(key);
      if (!item) {
        const err = new Error("NoSuchKey") as Error & { $metadata?: { httpStatusCode: number } };
        err.name = "NoSuchKey";
        err.$metadata = { httpStatusCode: 404 };
        throw err;
      }
      let slice = item.data;
      if (command.input.Range) {
        const match = /^bytes=(\d+)-(\d+)$/.exec(command.input.Range);
        if (match) {
          const start = Number(match[1]);
          const end = Number(match[2]);
          if (item.data.byteLength === 0 || start >= item.data.byteLength) {
            const err = new Error("InvalidRange") as Error & { $metadata?: { httpStatusCode: number } };
            err.name = "InvalidRange";
            err.$metadata = { httpStatusCode: 416 };
            throw err;
          }
          slice = item.data.subarray(start, end + 1);
        }
      }
      return {
        ContentType: item.contentType,
        ContentLength: slice.byteLength,
        Body: {
          async transformToByteArray() {
            return new Uint8Array(slice);
          },
        },
      };
    }
    if (command instanceof DeleteObjectCommand) {
      objects.delete(command.input.Key as string);
      return {};
    }
    throw new Error(`Unexpected command: ${String(command)}`);
  }) as typeof client.send;

  const store = new R2ObjectStore({
    accountId: "acct-test",
    accessKeyId: "test-access-key-id",
    secretAccessKey: "test-secret-access-key-0123456789abcdef",
    bucket: "xom-test-bucket",
    clock,
    client,
  });

  return { store, objects, sent, clock };
}

describe("R2ObjectStore", () => {
  const shared = createMockR2Store();

  testObjectStoreContract(
    "R2ObjectStore",
    () => shared.store,
    (_store, key, data, contentType) => {
      shared.objects.set(key, { data: new Uint8Array(data), contentType });
    },
  );

  test("presignPut and presignGet produce SigV4 R2 path-style URLs with expiry and response headers", async () => {
    const clock = new FakeClock(new Date("2026-12-10T10:00:00Z"));
    const store = new R2ObjectStore({
      accountId: "acct-test",
      accessKeyId: "test-access-key-id",
      secretAccessKey: "test-secret-access-key-0123456789abcdef",
      bucket: "xom-test-bucket",
      clock,
    });
    const put = await store.presignPut("users/u1/photo/p1.webp", "image/webp", 2_000_000, 300);
    const putUrl = new URL(put.url);
    expect(putUrl.origin).toBe("https://acct-test.r2.cloudflarestorage.com");
    expect(putUrl.pathname).toBe("/xom-test-bucket/users/u1/photo/p1.webp");
    expect(putUrl.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(putUrl.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(putUrl.searchParams.get("X-Amz-SignedHeaders")).toBe("content-type;host");
    expect(putUrl.searchParams.has("x-amz-checksum-crc32")).toBe(false);
    expect(putUrl.searchParams.has("x-amz-sdk-checksum-algorithm")).toBe(false);
    expect(put.headers).toEqual({ "Content-Type": "image/webp" });

    const get = await store.presignGet("spaces/s1/files/report.pdf", {
      contentType: "application/pdf",
      contentDisposition: 'attachment; filename="report.pdf"',
      ttlSeconds: 300,
    });
    const getUrl = new URL(get.url);
    expect(getUrl.origin).toBe("https://acct-test.r2.cloudflarestorage.com");
    expect(getUrl.pathname).toBe("/xom-test-bucket/spaces/s1/files/report.pdf");
    expect(getUrl.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(getUrl.searchParams.get("response-content-type")).toBe("application/pdf");
    expect(getUrl.searchParams.get("response-content-disposition")).toBe('attachment; filename="report.pdf"');
    expect(get.expiresAt.getTime()).toBe(clock.now().getTime() + 300_000);
  });

  test("put writes body, Content-Type and Cache-Control, and readHead handles empty files", async () => {
    const { store, objects, sent } = createMockR2Store();
    await store.put("world/team_office-floor.png", new Uint8Array([137, 80, 78, 71]), {
      contentType: "image/png",
      cacheControl: "public, max-age=3600",
    });
    expect(objects.get("world/team_office-floor.png")).toEqual({
      data: new Uint8Array([137, 80, 78, 71]),
      contentType: "image/png",
      cacheControl: "public, max-age=3600",
    });

    await store.put("world/empty.png", new Uint8Array(0), { contentType: "image/png" });
    const headBytes = await store.readHead("world/empty.png", 16);
    expect(headBytes).toEqual(new Uint8Array(0));
    const getCmd = sent.find((c) => c instanceof GetObjectCommand) as GetObjectCommand | undefined;
    expect(getCmd?.input.Range).toBe("bytes=0-15");
  });

  test("createObjectStore and createR2ObjectStore fail closed on missing R2 env", () => {
    const base = {
      APP_ENV: "production",
      OBJECT_STORE: "r2",
      R2_ACCOUNT_ID: "acct-prod",
      R2_ACCESS_KEY_ID: "ak-prod",
      R2_SECRET_ACCESS_KEY: "s".repeat(32),
      R2_BUCKET: "xom-prod",
    };
    const store = createObjectStore(base, new FakeClock());
    expect(store).toBeInstanceOf(R2ObjectStore);
    expect((store as R2ObjectStore).bucket).toBe("xom-prod");
    expect((store as R2ObjectStore).endpoint).toBe("https://acct-prod.r2.cloudflarestorage.com");

    expect(() => createObjectStore({ ...base, R2_ACCOUNT_ID: undefined }, new FakeClock())).toThrow(
      "R2_ACCOUNT_ID",
    );
    expect(() => createObjectStore({ ...base, R2_ACCESS_KEY_ID: undefined }, new FakeClock())).toThrow(
      "R2_ACCESS_KEY_ID",
    );
    expect(() => createObjectStore({ ...base, R2_SECRET_ACCESS_KEY: "short" }, new FakeClock())).toThrow(
      "at least 32",
    );
    expect(() => createObjectStore({ ...base, R2_BUCKET: undefined }, new FakeClock())).toThrow("R2_BUCKET");

    const assetsStore = createR2ObjectStore(
      { ...base, R2_BUCKET: undefined, R2_ASSETS_BUCKET: "xom-assets", R2_ENDPOINT: "https://r2.local/" },
      new FakeClock(),
      "R2_ASSETS_BUCKET",
    );
    expect(assetsStore.bucket).toBe("xom-assets");
    expect(assetsStore.endpoint).toBe("https://r2.local");
    expect(() =>
      createR2ObjectStore({ ...base, R2_ASSETS_BUCKET: base.R2_BUCKET }, new FakeClock(), "R2_ASSETS_BUCKET"),
    ).toThrow("R2_ASSETS_BUCKET must differ from R2_BUCKET");
    expect(() => createObjectStore({ ...base, R2_ASSETS_BUCKET: base.R2_BUCKET }, new FakeClock())).toThrow(
      "R2_ASSETS_BUCKET must differ from R2_BUCKET",
    );
  });

  test("only treats NoSuchKey and NotFound as missing objects", async () => {
    const client = new S3Client({
      region: "auto",
      endpoint: "https://acct-test.r2.cloudflarestorage.com",
      forcePathStyle: true,
      credentials: {
        accessKeyId: "test-access-key-id",
        secretAccessKey: "test-secret-access-key-0123456789abcdef",
      },
    });
    const store = new R2ObjectStore({
      accountId: "acct-test",
      accessKeyId: "test-access-key-id",
      secretAccessKey: "test-secret-access-key-0123456789abcdef",
      bucket: "xom-test-bucket",
      client,
    });
    const wrongBucket = Object.assign(new Error("bucket not found"), {
      name: "S3ServiceException",
      $metadata: { httpStatusCode: 404 },
    });
    client.send = (async () => {
      throw wrongBucket;
    }) as typeof client.send;

    await expect(store.head("users/u1/photo/p1.webp")).rejects.toBe(wrongBucket);
    await expect(store.readHead("users/u1/photo/p1.webp", 16)).rejects.toBe(wrongBucket);
    await expect(store.delete("users/u1/photo/p1.webp")).rejects.toBe(wrongBucket);
  });
});

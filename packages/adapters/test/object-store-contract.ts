import { describe, expect, test } from "bun:test";
import type { ObjectStore } from "@xom/core/ports/object-store";

export function testObjectStoreContract(
  name: string,
  makeStore: () => ObjectStore,
  saveMockFile?: (store: ObjectStore, key: string, data: Buffer, contentType: string) => void,
) {
  describe(`ObjectStore contract: ${name}`, () => {
    test("presignPut returns upload url and content-type headers", async () => {
      const store = makeStore();
      const res = await store.presignPut("users/u1/photo/p1.webp", "image/webp", 2 * 1024 * 1024, 300);
      expect(typeof res.url).toBe("string");
      expect(res.url).toContain("users/u1/photo/p1.webp");
      expect(res.headers).toEqual({ "Content-Type": "image/webp" });
    });

    test("head returns null when object does not exist", async () => {
      const store = makeStore();
      const meta = await store.head("users/u1/non-existent.jpg");
      expect(meta).toBeNull();
    });

    test("delete on non-existent object succeeds without error", async () => {
      const store = makeStore();
      await expect(store.delete("users/u1/never-existed.jpg")).resolves.toBeUndefined();
    });

    test("head and delete round trip when object exists", async () => {
      if (!saveMockFile) return;
      const store = makeStore();
      const key = "users/u1/photo/test-roundtrip.webp";
      const buffer = Buffer.from("fake-webp-image-data-binary");

      saveMockFile(store, key, buffer, "image/webp");

      const meta = await store.head(key);
      expect(meta).not.toBeNull();
      expect(meta?.sizeBytes).toBe(buffer.length);
      expect(meta?.contentType).toBe("image/webp");

      await store.delete(key);
      const afterDelete = await store.head(key);
      expect(afterDelete).toBeNull();
    });

    test("presignGet returns a url for the key that expires after ttlSeconds", async () => {
      const store = makeStore();
      const before = Date.now();
      const res = await store.presignGet("spaces/s1/files/f1.pdf", {
        contentType: "application/pdf",
        contentDisposition: "inline",
        ttlSeconds: 300,
      });
      expect(typeof res.url).toBe("string");
      expect(res.url).toContain("spaces/s1/files/f1.pdf");
      expect(res.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 300_000 - 1000);
      expect(res.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 300_000 + 1000);
    });

    test("readHead returns null when object does not exist", async () => {
      const store = makeStore();
      expect(await store.readHead("spaces/s1/files/missing.pdf", 16)).toBeNull();
    });

    test("readHead returns at most maxBytes from the start of the object", async () => {
      if (!saveMockFile) return;
      const store = makeStore();
      const key = "spaces/s1/files/read-head.pdf";
      const buffer = Buffer.from("%PDF-1.7 the rest of the document body");
      saveMockFile(store, key, buffer, "application/pdf");

      const head = await store.readHead(key, 8);
      expect(head).not.toBeNull();
      expect(Buffer.from(head ?? new Uint8Array()).toString("latin1")).toBe("%PDF-1.7");

      const whole = await store.readHead(key, 4096);
      expect(whole?.length).toBe(buffer.length);

      await store.delete(key);
    });

    test("rejects path traversal attempts in object key", async () => {
      const store = makeStore();
      expect(store.presignPut("../etc/passwd", "image/webp", 1000, 60)).rejects.toThrow();
      expect(store.head("../etc/passwd")).resolves.toBeNull();
      expect(store.readHead("../etc/passwd", 16)).resolves.toBeNull();
      expect(
        store.presignGet("../etc/passwd", {
          contentType: "text/plain",
          contentDisposition: "attachment",
          ttlSeconds: 60,
        }),
      ).rejects.toThrow();
    });
  });
}

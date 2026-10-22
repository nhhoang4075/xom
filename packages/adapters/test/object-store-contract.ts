import { describe, expect, test } from "bun:test";
import type { ObjectStore } from "@xom/core/ports/object-store";

/**
 * Bộ contract test tái sử dụng cho port {@link ObjectStore}.
 * Áp dụng cho mọi adapter của ObjectStore theo spec/03 §4.
 */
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

    test("rejects path traversal attempts in object key", async () => {
      const store = makeStore();
      expect(store.presignPut("../etc/passwd", "image/webp", 1000, 60)).rejects.toThrow();
      expect(store.head("../etc/passwd")).resolves.toBeNull();
    });
  });
}

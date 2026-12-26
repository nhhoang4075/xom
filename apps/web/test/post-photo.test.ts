import { expect, test } from "bun:test";
import { accessTokens } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { compressPostPhoto, fetchPostPhoto, POST_PHOTO_MAX_INPUT, uploadPostPhoto } from "#src/lib/photo.ts";

test("rejects post photo larger than 10 MB before decoding", async () => {
  const blob = new Blob([new Uint8Array(POST_PHOTO_MAX_INPUT + 1)]);
  await expect(compressPostPhoto(blob)).rejects.toThrow("10 MB");
});

test("preserves aspect ratio and compresses an oversized source below the upload cap", async () => {
  const originals = { Image: globalThis.Image, document: globalThis.document, URL: globalThis.URL };
  let canvas: { width: number; height: number } | undefined;
  const sizes: number[][] = [];
  const globals = globalThis as unknown as Record<string, unknown>;
  globals.Image = class {
    width = 4000;
    height = 2000;
    onload = () => {};
    set src(_: string) {
      queueMicrotask(() => this.onload());
    }
  };
  globals.URL = { createObjectURL: () => "blob:preview", revokeObjectURL: () => {} };
  globals.document = {
    createElement: () => {
      const object = {
        width: 0,
        height: 0,
        getContext: () => ({
          fillRect: () => {},
          drawImage: () => {
            sizes.push([object.width, object.height]);
          },
        }),
        toBlob: (cb: (b: Blob) => void, type: string) => {
          cb(new Blob([new Uint8Array(object.width > 1600 ? 2 * 1024 * 1024 + 1 : 100)], { type }));
        },
      };
      canvas = object;
      return object;
    },
  };
  try {
    const photo = await compressPostPhoto(new Blob(["test"], { type: "image/png" }));
    expect(photo.contentType).toBe("image/webp");
    expect(photo.blob.size).toBe(100);
    expect(sizes[0]).toEqual([2048, 1024]);
    expect([canvas?.width, canvas?.height]).toEqual([1536, 768]);
  } finally {
    Object.assign(globals, originals);
  }
});

test("uploads post photo through its own ticket, not the avatar endpoint", async () => {
  const original = api.createPostPhotoUpload;
  const fetchBefore = globalThis.fetch;
  let method: string | undefined;
  const blob = new Blob(["photo"], { type: "image/jpeg" });
  try {
    api.createPostPhotoUpload = async (request) => {
      expect(request).toEqual({ contentType: "image/jpeg", sizeBytes: 5 });
      return {
        uploadUrl: "https://example.test/put",
        uploadHeaders: { "Content-Type": "image/jpeg" },
        photoKey: "users/a/posts/b.jpg",
        expiresAt: "2026-12-24T00:00:00Z",
      };
    };
    globalThis.fetch = (async (_url: unknown, init?: RequestInit) => {
      method = init?.method;
      expect(init?.body).toBe(blob);
      return new Response(null, { status: 200 });
    }) as typeof fetch;
    expect(await uploadPostPhoto(blob, "image/jpeg")).toBe("users/a/posts/b.jpg");
    expect(method).toBe("PUT");
  } finally {
    api.createPostPhotoUpload = original;
    globalThis.fetch = fetchBefore;
  }
});

test("post photo fetch uses bearer authentication and avoids reuse across sessions", async () => {
  const original = globalThis.fetch;
  accessTokens.set({ accessToken: "test-token", accessTokenExpiresAt: "" });
  try {
    globalThis.fetch = (async (url: unknown, init?: RequestInit) => {
      expect(String(url)).toContain("/photos/users/a/posts/b.jpg");
      expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer test-token");
      expect(init?.cache).toBe("no-store");
      expect(init?.credentials).toBe("omit");
      return new Response(new Blob(["photo"], { type: "image/jpeg" }));
    }) as typeof fetch;
    expect((await fetchPostPhoto("users/a/posts/b.jpg")).size).toBe(5);
  } finally {
    accessTokens.clear();
    globalThis.fetch = original;
  }
});

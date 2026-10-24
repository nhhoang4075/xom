import { describe, expect, test } from "bun:test";
import { api } from "#src/lib/api/endpoints.ts";
import { cropAndCompressAvatar, photoUrl, uploadAvatar } from "#src/lib/photo.ts";

describe("photoUrl", () => {
  test("returns null for null, undefined or empty key", () => {
    expect(photoUrl(null)).toBeNull();
    expect(photoUrl(undefined)).toBeNull();
    expect(photoUrl("")).toBeNull();
  });

  test("builds full URL from photoKey using the dev default", () => {
    const key = "users/0194d6c0-0000-7000-8000-000000000001/photo/0194d6c0-0000-7000-8000-000000000002.webp";
    const url = photoUrl(key);
    expect(url).toBe(`http://localhost:3001/dev/objects/${key}`);
  });

  test("does not fallback to localhost outside dev/test", () => {
    const origEnv = process.env.NODE_ENV;
    const origUrl = process.env.PUBLIC_FILES_URL;
    const origNextUrl = process.env.NEXT_PUBLIC_FILES_URL;

    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      delete process.env.PUBLIC_FILES_URL;
      delete process.env.NEXT_PUBLIC_FILES_URL;

      const key = "users/1/photo/2.webp";
      expect(photoUrl(key)).toBeNull();
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = origEnv;
      if (origUrl !== undefined) process.env.PUBLIC_FILES_URL = origUrl;
      if (origNextUrl !== undefined) process.env.NEXT_PUBLIC_FILES_URL = origNextUrl;
    }
  });

  test("reads NEXT_PUBLIC_FILES_URL in production client bundles", () => {
    const origEnv = process.env.NODE_ENV;
    const origUrl = process.env.PUBLIC_FILES_URL;
    const origNextUrl = process.env.NEXT_PUBLIC_FILES_URL;

    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = "production";
      process.env.PUBLIC_FILES_URL = "https://server-only-files.example.test";
      process.env.NEXT_PUBLIC_FILES_URL = "https://files.example.test";
      expect(photoUrl("users/1/photo/2.webp")).toBe("https://files.example.test/users/1/photo/2.webp");

      process.env.NEXT_PUBLIC_FILES_URL = "https://public-files.example.test/";
      expect(photoUrl("users/1/photo/2.webp")).toBe("https://public-files.example.test/users/1/photo/2.webp");
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = origEnv;
      if (origUrl !== undefined) process.env.PUBLIC_FILES_URL = origUrl;
      else delete process.env.PUBLIC_FILES_URL;
      if (origNextUrl !== undefined) process.env.NEXT_PUBLIC_FILES_URL = origNextUrl;
      else delete process.env.NEXT_PUBLIC_FILES_URL;
    }
  });
});

describe("cropAndCompressAvatar", () => {
  test("crops to square 512x512 and prefers image/webp when supported", async () => {
    const originalImage = globalThis.Image;
    const originalCreateElement = globalThis.document?.createElement;
    const originalUrl = globalThis.URL;

    let drawnWidth = 0;
    let drawnHeight = 0;

    (globalThis as unknown as Record<string, unknown>).Image = class {
      width = 800;
      height = 600;
      onload: () => void = () => {};
      set src(_: string) {
        setTimeout(() => this.onload(), 0);
      }
    };

    (globalThis as unknown as Record<string, unknown>).URL = {
      createObjectURL: () => "blob:fake-url",
      revokeObjectURL: () => {},
    };

    (globalThis as unknown as Record<string, unknown>).document = {
      createElement: (tag: string) => {
        if (tag === "canvas") {
          return {
            width: 0,
            height: 0,
            getContext: () => ({
              drawImage: (
                _img: unknown,
                _sx: number,
                _sy: number,
                _sw: number,
                _sh: number,
                _dx: number,
                _dy: number,
                dw: number,
                dh: number,
              ) => {
                drawnWidth = dw;
                drawnHeight = dh;
              },
            }),
            toBlob: (cb: (b: Blob) => void, type: string) => {
              if (type === "image/webp") {
                cb(new Blob(["webp"], { type: "image/webp" }));
              }
            },
          };
        }
        return originalCreateElement?.call(globalThis.document, tag);
      },
    };

    try {
      const file = new Blob(["fake-img"], { type: "image/png" });
      const result = await cropAndCompressAvatar(file);
      expect(result.contentType).toBe("image/webp");
      expect(result.blob.type).toBe("image/webp");
      expect(result.previewUrl).toBe("blob:fake-url");
      expect(drawnWidth).toBe(512);
      expect(drawnHeight).toBe(512);
    } finally {
      (globalThis as unknown as Record<string, unknown>).Image = originalImage;
      (globalThis as unknown as Record<string, unknown>).URL = originalUrl;
      (
        globalThis as unknown as {
          document: { createElement: typeof originalCreateElement };
        }
      ).document.createElement = originalCreateElement;
    }
  });

  test("falls back to image/jpeg if browser returns PNG when requesting WebP (Safari fallback)", async () => {
    const originalImage = globalThis.Image;
    const originalCreateElement = globalThis.document?.createElement;
    const originalUrl = globalThis.URL;

    (globalThis as unknown as Record<string, unknown>).Image = class {
      width = 1000;
      height = 1000;
      onload: () => void = () => {};
      set src(_: string) {
        setTimeout(() => this.onload(), 0);
      }
    };

    (globalThis as unknown as Record<string, unknown>).URL = {
      createObjectURL: () => "blob:fake-url",
      revokeObjectURL: () => {},
    };

    (globalThis as unknown as Record<string, unknown>).document = {
      createElement: (tag: string) => {
        if (tag === "canvas") {
          return {
            width: 0,
            height: 0,
            getContext: () => ({
              drawImage: () => {},
            }),
            toBlob: (cb: (b: Blob) => void, type: string) => {
              if (type === "image/webp") {
                // Browser secretly outputs PNG when requesting WebP
                cb(new Blob(["png"], { type: "image/png" }));
              } else if (type === "image/jpeg") {
                cb(new Blob(["jpeg"], { type: "image/jpeg" }));
              }
            },
          };
        }
        return originalCreateElement?.call(globalThis.document, tag);
      },
    };

    try {
      const file = new Blob(["fake-img"], { type: "image/jpeg" });
      const result = await cropAndCompressAvatar(file);
      expect(result.contentType).toBe("image/jpeg");
      expect(result.blob.type).toBe("image/jpeg");
      expect(result.previewUrl).toBe("blob:fake-url");
    } finally {
      (globalThis as unknown as Record<string, unknown>).Image = originalImage;
      (globalThis as unknown as Record<string, unknown>).URL = originalUrl;
      (
        globalThis as unknown as {
          document: { createElement: typeof originalCreateElement };
        }
      ).document.createElement = originalCreateElement;
    }
  });
});

describe("uploadAvatar", () => {
  test("issues ticket and puts binary data to uploadUrl", async () => {
    const origCreatePhotoUpload = api.createPhotoUpload;
    const origFetch = globalThis.fetch;

    let putUrl = "";
    let putHeaders: Record<string, string> = {};
    let putBody: unknown = null;

    api.createPhotoUpload = async (req) => {
      expect(req.contentType).toBe("image/webp");
      expect(req.sizeBytes).toBe(10);
      return {
        uploadUrl: "http://store.test/upload",
        uploadHeaders: { "Content-Type": "image/webp" },
        expiresAt: "2026-10-22T10:00:00Z",
        photoKey: "users/u1/photo/p1.webp",
      };
    };

    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      putUrl = url;
      putHeaders = (init?.headers ?? {}) as Record<string, string>;
      putBody = init?.body;
      return { ok: true, status: 200 } as Response;
    }) as unknown as typeof fetch;

    try {
      const blob = new Blob(["0123456789"], { type: "image/webp" });
      const key = await uploadAvatar(blob, "image/webp");
      expect(key).toBe("users/u1/photo/p1.webp");
      expect(putUrl).toBe("http://store.test/upload");
      expect(putHeaders["Content-Type"]).toBe("image/webp");
      expect(putBody).toBe(blob);
    } finally {
      api.createPhotoUpload = origCreatePhotoUpload;
      globalThis.fetch = origFetch;
    }
  });
});

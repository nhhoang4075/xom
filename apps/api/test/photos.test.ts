import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DiskObjectStore } from "@xom/adapters";
import { type Endpoint, endpointById } from "@xom/protocol";
import type { Request, Response } from "express";
import { PhotosController, profilePhotoContentType } from "#src/photos/photos.controller.ts";

const USER_ID = "0194d6c0-0000-7000-8000-000000000001";
const PHOTO_ID = "0194d6c0-0000-7000-8000-000000000002";
const SPACE_ID = "0194d6c0-0000-7000-8000-000000000003";
const SPACE_PHOTO_ID = "0194d6c0-0000-7000-8000-000000000004";
const PHOTO_KEY = `users/${USER_ID}/photo/${PHOTO_ID}.webp`;
const SPACE_PHOTO_KEY = `spaces/${SPACE_ID}/photo/${SPACE_PHOTO_ID}.webp`;
const SPACE_JPEG_PHOTO_KEY = `spaces/${SPACE_ID}/photo/${SPACE_PHOTO_ID}.jpg`;
const NOW = new Date("2026-12-12T00:00:00.000Z");
const clock = { now: () => new Date(NOW) };

let directory: string;
let objectStore: DiskObjectStore;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "xom-photo-read-"));
  objectStore = new DiskObjectStore({
    baseDir: directory,
    apiOrigin: "http://localhost:3001",
    secret: "photo-read-test-secret-0123456789",
    clock,
  });
});

afterAll(async () => {
  if (directory) await rm(directory, { recursive: true, force: true });
});

function requestFor(key: string): Request {
  return { params: { key: key.split("/") } } as unknown as Request;
}

function responseForRedirect() {
  const state = { status: 200, headers: new Map<string, string>() };
  const response = {
    setHeader: (name: string, value: string) => state.headers.set(name.toLowerCase(), value),
    redirect: (status: number, url: string) => {
      state.status = status;
      state.headers.set("location", url);
    },
  } as unknown as Response;
  return { state, response };
}

describe("GET /photos/*key", () => {
  test("accepts only exact user profile photo keys", () => {
    expect(profilePhotoContentType(PHOTO_KEY)).toBe("image/webp");
    expect(profilePhotoContentType(`users/${USER_ID}/photo/${PHOTO_ID}.jpg`)).toBe("image/jpeg");
    expect(profilePhotoContentType(`users/not-a-uuid/photo/${PHOTO_ID}.webp`)).toBeNull();
    expect(profilePhotoContentType(`users/${USER_ID}/photo/not-a-uuid.webp`)).toBeNull();
    expect(profilePhotoContentType(`../${PHOTO_KEY}`)).toBeNull();
    expect(profilePhotoContentType(`other/${USER_ID}/photo/${PHOTO_ID}.webp`)).toBeNull();
    expect(profilePhotoContentType(`users/${USER_ID}/photo/${PHOTO_ID}.jpeg`)).toBeNull();
    expect(profilePhotoContentType(SPACE_PHOTO_KEY)).toBeNull();
  });

  test("accepts an optional token and uses the default anonymous rate limit", () => {
    const endpoint: Endpoint = endpointById("getPhoto");
    expect(endpoint.auth).toBe("optional");
    expect(endpoint.rateLimit).toBeUndefined();
  });

  test("redirects to a 1-hour signed disk read with the public cache header", async () => {
    objectStore.saveObject(PHOTO_KEY, Buffer.from("photo bytes"), "image/webp");

    const controller = new PhotosController(objectStore, null as never);
    const { state, response } = responseForRedirect();
    await controller.getPhoto(requestFor(PHOTO_KEY), response, null);
    expect(state.status).toBe(302);
    expect(state.headers.get("cache-control")).toBe("public, max-age=1800");

    const location = state.headers.get("location");
    expect(location).not.toBeNull();
    const signedUrl = new URL(location as string);
    expect(signedUrl.pathname).toBe(`/dev/objects/${PHOTO_KEY}`);
    const expiresAt = Number(signedUrl.searchParams.get("expires"));
    expect(expiresAt).toBe(NOW.getTime() + 3600 * 1000);
    expect(signedUrl.searchParams.get("type")).toBe("image/webp");
    expect(signedUrl.searchParams.get("disposition")).toBe("inline");
    expect(
      objectStore.verifyGetSignature(
        PHOTO_KEY,
        "image/webp",
        "inline",
        expiresAt,
        signedUrl.searchParams.get("sig") ?? "",
      ),
    ).toBe(true);
    expect(objectStore.getObject(PHOTO_KEY)?.data.toString()).toBe("photo bytes");
  });

  test("redirects public space photos with the content type matched to the extension", async () => {
    const controller = new PhotosController(objectStore, null as never);
    for (const [key, contentType] of [
      [SPACE_PHOTO_KEY, "image/webp"],
      [SPACE_JPEG_PHOTO_KEY, "image/jpeg"],
    ] as const) {
      objectStore.saveObject(key, Buffer.from("space photo bytes"), contentType);
      const { state, response } = responseForRedirect();
      await controller.getPhoto(requestFor(key), response, null);

      expect(state.status).toBe(302);
      expect(state.headers.get("cache-control")).toBe("public, max-age=1800");
      const signedUrl = new URL(state.headers.get("location") as string);
      expect(signedUrl.pathname).toBe(`/dev/objects/${key}`);
      expect(signedUrl.searchParams.get("type")).toBe(contentType);
      expect(signedUrl.searchParams.get("disposition")).toBe("inline");
    }
  });

  test("gives no signed post photo URL for a profile photo key", async () => {
    const controller = new PhotosController(objectStore, null as never);
    await expect(controller.getPostPhotoUrl(requestFor(PHOTO_KEY), null)).rejects.toMatchObject({
      code: "not_found",
    });
  });

  test("returns 404 for invalid photo keys", async () => {
    const controller = new PhotosController(objectStore, null as never);
    const invalidKeys = [
      `users/not-a-uuid/photo/${PHOTO_ID}.webp`,
      `other/${USER_ID}/photo/${PHOTO_ID}.webp`,
      `spaces/not-a-uuid/photo/${SPACE_PHOTO_ID}.webp`,
      `spaces/${SPACE_ID}/photo/${SPACE_PHOTO_ID}.jpeg`,
    ];
    for (const key of invalidKeys) {
      const { response } = responseForRedirect();
      await expect(controller.getPhoto(requestFor(key), response, null)).rejects.toMatchObject({
        code: "not_found",
      });
    }
  });
});

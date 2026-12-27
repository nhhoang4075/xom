/** Profile. Real Postgres, own database suffix `users_profile` (see ./setup.ts). */
import { describe, expect, test } from "bun:test";
import { randomIds } from "@xom/adapters";
import {
  createPhotoUpload,
  getMe,
  isOwnPhotoKey,
  PHOTO_MAX_BYTES,
  updateMe as updateMeService,
} from "#src/index.ts";
import { useServices } from "#test/setup.ts";

const { deps, objectStore, signUp, codeOf } = useServices("users_profile");
const quietLogger: { warn: (message: string, extra?: unknown) => void } = { warn: () => {} };

function updateMe(
  allDeps: typeof deps,
  userId: string,
  patch: Parameters<typeof updateMeService>[2],
  logger: typeof quietLogger = quietLogger,
) {
  return updateMeService(
    { db: allDeps.db, clock: allDeps.clock, objectStore: allDeps.objectStore, logger },
    userId,
    patch,
  );
}

describe("profile photo", () => {
  const userId = "0194d6c0-0000-7000-8000-000000000001";
  const photoId = "0194d6c0-0000-7000-8000-000000000002";

  test("isOwnPhotoKey verifies userId, prefix and allowed extensions (.webp, .jpg)", () => {
    expect(isOwnPhotoKey(userId, `users/${userId}/photo/${photoId}.webp`)).toBe(true);
    expect(isOwnPhotoKey(userId, `users/${userId}/photo/${photoId}.jpg`)).toBe(true);
    // Disallowed extensions: png, gif
    expect(isOwnPhotoKey(userId, `users/${userId}/photo/${photoId}.png`)).toBe(false);
    expect(isOwnPhotoKey(userId, `users/${userId}/photo/${photoId}.gif`)).toBe(false);
    // Other user's photo key
    const otherId = "0194d6c0-0000-7000-8000-000000000099";
    expect(isOwnPhotoKey(userId, `users/${otherId}/photo/${photoId}.webp`)).toBe(false);
    // Path traversal / malformed
    expect(isOwnPhotoKey(userId, `users/${userId}/photo/../${photoId}.webp`)).toBe(false);
  });

  test("createPhotoUpload issues presigned tickets for webp and jpeg", async () => {
    const webpRes = await createPhotoUpload(deps, userId, {
      contentType: "image/webp",
      sizeBytes: 100_000,
    });
    expect(webpRes.expiresAt).toBe(new Date(deps.clock.now().getTime() + 5 * 60 * 1000).toISOString());
    expect(webpRes.photoKey).toMatch(new RegExp(`^users/${userId}/photo/[0-9a-f-]{36}\\.webp$`));
    expect(webpRes.uploadUrl).toStartWith(`http://localhost:3001/dev/objects/${webpRes.photoKey}`);
    expect(webpRes.uploadUrl).toContain("sig=");
    expect(webpRes.uploadHeaders).toEqual({ "Content-Type": "image/webp" });

    const jpegRes = await createPhotoUpload(deps, userId, {
      contentType: "image/jpeg",
      sizeBytes: 200_000,
    });
    expect(jpegRes.photoKey).toMatch(new RegExp(`^users/${userId}/photo/[0-9a-f-]{36}\\.jpg$`));
    expect(jpegRes.uploadHeaders).toEqual({ "Content-Type": "image/jpeg" });
  });

  test("updateMe validates photoKey in object store and deletes old photo on change or removal", async () => {
    const a = await signUp("photo-a");
    const b = await signUp("photo-b");
    const keyA = `users/${a.user.id}/photo/${randomIds.uuid()}.webp`;

    // 1. Not uploaded yet in objectStore -> validation_failed
    expect(await codeOf(updateMe(deps, a.user.id, { photoKey: keyA }))).toBe("validation_failed");

    // 2. Uploaded with wrong mime type -> validation_failed
    objectStore.saveObject(keyA, Buffer.from("data"), "image/jpeg");
    expect(await codeOf(updateMe(deps, a.user.id, { photoKey: keyA }))).toBe("validation_failed");

    // 3. Uploaded with size > 2MB -> validation_failed
    const bigBuf = Buffer.alloc(PHOTO_MAX_BYTES + 1);
    objectStore.saveObject(keyA, bigBuf, "image/webp");
    expect(await codeOf(updateMe(deps, a.user.id, { photoKey: keyA }))).toBe("validation_failed");

    // 4. Valid upload -> success
    objectStore.saveObject(keyA, Buffer.from("small-webp-data"), "image/webp");
    expect((await updateMe(deps, a.user.id, { photoKey: keyA })).photoKey).toBe(keyA);

    // IDOR check: user B cannot use user A's photo key
    expect(await codeOf(updateMe(deps, b.user.id, { photoKey: keyA }))).toBe("validation_failed");
    expect(await codeOf(updateMe(deps, b.user.id, { photoKey: "users/x/../../etc/passwd" }))).toBe(
      "validation_failed",
    );

    // 5. Update to a new photo -> old photo keyA is deleted from objectStore
    const keyA2 = `users/${a.user.id}/photo/${randomIds.uuid()}.jpg`;
    objectStore.saveObject(keyA2, Buffer.from("small-jpeg-data"), "image/jpeg");
    const me2 = await updateMe(deps, a.user.id, { photoKey: keyA2 });
    expect(me2.photoKey).toBe(keyA2);
    expect(await objectStore.head(keyA)).toBeNull();
    expect(await objectStore.head(keyA2)).not.toBeNull();

    // 6. Set photoKey: null -> removes photo and deletes keyA2 from objectStore
    const me3 = await updateMe(deps, a.user.id, { photoKey: null });
    expect(me3.photoKey).toBeNull();
    expect(await objectStore.head(keyA2)).toBeNull();
  });

  test("updateMe fails closed if deps.objectStore is missing when patch.photoKey is provided", async () => {
    const u = await signUp("photo-failclosed");
    const key = `users/${u.user.id}/photo/${randomIds.uuid()}.webp`;
    expect(() =>
      updateMeService({ db: deps.db, clock: deps.clock, logger: quietLogger }, u.user.id, { photoKey: key }),
    ).toThrow("objectStore is required when patch.photoKey is provided");
  });

  test("updateMe does not fail if deleting old photo throws an error", async () => {
    const u = await signUp("photo-delete-error");
    const p1 = `users/${u.user.id}/photo/${randomIds.uuid()}.webp`;
    objectStore.saveObject(p1, Buffer.from("data1"), "image/webp");
    await updateMe(deps, u.user.id, { photoKey: p1 });

    const p2 = `users/${u.user.id}/photo/${randomIds.uuid()}.webp`;
    objectStore.saveObject(p2, Buffer.from("data2"), "image/webp");

    // Mock delete to throw
    const warnings: string[] = [];
    const logger = { warn: (message: string) => warnings.push(message) };
    const origDelete = objectStore.delete.bind(objectStore);
    objectStore.delete = async () => {
      throw new Error("Disk write error or permission denied");
    };
    try {
      const updated = await updateMe(deps, u.user.id, { photoKey: p2 }, logger);
      expect(updated.photoKey).toBe(p2);
      expect(warnings).toEqual([`Failed to delete old photo ${p1}`]);
    } finally {
      objectStore.delete = origDelete;
    }
  });
});

describe("profile", () => {
  test("get and update, handle collisions", async () => {
    const a = await signUp("pa");
    const b = await signUp("pb");
    const me = await updateMe(deps, a.user.id, {
      displayName: "Lan Anh",
      bio: "xin chào",
      handle: "lan_anh",
    });
    expect(me).toMatchObject({ displayName: "Lan Anh", bio: "xin chào", handle: "lan_anh" });
    expect((await getMe(deps, a.user.id)).handle).toBe("lan_anh");
    expect(await codeOf(updateMe(deps, b.user.id, { handle: "lan_anh" }))).toBe("handle_taken");
  });
});

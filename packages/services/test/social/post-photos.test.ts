import { describe, expect, test } from "bun:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DiskObjectStore } from "@xom/adapters";
import {
  createPost,
  createPostPhotoUpload,
  createSpace,
  deletePost,
  requireReadablePostPhoto,
  updatePost,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { spaceMembers } = schema;
const { deps, signUp, codeOf } = useServices("social_post_photos");

const objectStore = new DiskObjectStore({
  baseDir: await mkdtemp(join(tmpdir(), "xom-post-photos-")),
  apiOrigin: "http://localhost:3001",
  secret: "post-photo-test-secret-0123456789",
  clock: { now: () => new Date() },
});
const withStore = () => ({ ...deps, objectStore });

async function uploaded(userId: string, contentType: "image/webp" | "image/jpeg" = "image/webp", size = 16) {
  const ticket = await createPostPhotoUpload(withStore(), userId, { contentType, sizeBytes: size });
  objectStore.saveObject(ticket.photoKey, Buffer.alloc(size), contentType);
  return ticket.photoKey;
}

const body = (photoKeys: string[], spaceId?: string) => ({ text: "Ảnh", spaceId, photoKeys });

describe("post photos", () => {
  test("a ticket issues a key under the caller's posts prefix", async () => {
    const author = (await signUp("ticket")).user.id;
    const webp = await createPostPhotoUpload(withStore(), author, {
      contentType: "image/webp",
      sizeBytes: 16,
    });
    const jpeg = await createPostPhotoUpload(withStore(), author, {
      contentType: "image/jpeg",
      sizeBytes: 16,
    });
    expect(webp.photoKey).toMatch(new RegExp(`^users/${author}/posts/[0-9a-f-]{36}\\.webp$`));
    expect(jpeg.photoKey).toEndWith(".jpg");
  });

  test("a post keeps up to four of the caller's uploaded photos and an edit replaces them", async () => {
    const author = (await signUp("keeper")).user.id;
    const first = await uploaded(author);
    const second = await uploaded(author, "image/jpeg");
    const post = await createPost(withStore(), author, body([first, second]));
    expect(post.photoKeys).toEqual([first, second]);
    expect((await updatePost(withStore(), author, post.postId, { text: "Sửa" })).photoKeys).toEqual([
      first,
      second,
    ]);
    expect((await updatePost(withStore(), author, post.postId, { photoKeys: [second] })).photoKeys).toEqual([
      second,
    ]);
    expect((await updatePost(withStore(), author, post.postId, { photoKeys: [] })).photoKeys).toEqual([]);
  });

  test("foreign, missing, mismatched, oversized and repeated keys are refused", async () => {
    const author = (await signUp("strict")).user.id;
    const other = (await signUp("other")).user.id;
    const mine = await uploaded(author);
    const theirs = await uploaded(other);
    const missing = (
      await createPostPhotoUpload(withStore(), author, { contentType: "image/webp", sizeBytes: 16 })
    ).photoKey;
    const mismatched = await uploaded(author);
    objectStore.saveObject(mismatched, Buffer.alloc(16), "image/jpeg");
    const oversized = await uploaded(author);
    objectStore.saveObject(oversized, Buffer.alloc(2 * 1024 * 1024 + 1), "image/webp");
    const profile = `users/${author}/photo/${deps.ids.uuid()}.webp`;
    objectStore.saveObject(profile, Buffer.alloc(16), "image/webp");

    for (const keys of [[theirs], [missing], [mismatched], [oversized], [profile], [mine, mine]]) {
      expect(await codeOf(createPost(withStore(), author, body(keys)))).toBe("validation_failed");
    }
    const post = await createPost(withStore(), author, body([mine]));
    expect(await codeOf(updatePost(withStore(), author, post.postId, { photoKeys: [theirs] }))).toBe(
      "validation_failed",
    );
  });

  test("a photo is readable only by its uploader until a readable post holds it", async () => {
    const owner = (await signUp("space-owner")).user.id;
    const space = await createSpace(deps, owner, {
      name: "Photo space",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const member = (await signUp("space-member")).user.id;
    const outsider = (await signUp("space-outsider")).user.id;
    await deps.db.insert(spaceMembers).values({ spaceId: space.spaceId, userId: member, role: "member" });
    const key = await uploaded(member);
    const read = (viewer: string | null) => requireReadablePostPhoto(deps, viewer, key);

    await read(member);
    expect(await codeOf(read(owner))).toBe("not_found");
    expect(await codeOf(read(null))).toBe("not_found");

    const post = await createPost(withStore(), member, body([key], space.spaceId));
    await read(member);
    await read(owner);
    expect(await codeOf(read(outsider))).toBe("not_found");
    expect(await codeOf(read(null))).toBe("not_found");

    await deletePost(deps, member, post.postId);
    expect(await codeOf(read(owner))).toBe("not_found");
    await read(member);
  });

  test("anyone reads the photo of a public post", async () => {
    const author = (await signUp("public-author")).user.id;
    const key = await uploaded(author);
    await createPost(withStore(), author, { ...body([key]), audience: "public" });
    await requireReadablePostPhoto(deps, null, key);
  });
});

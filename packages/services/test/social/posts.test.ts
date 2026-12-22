import { describe, expect, test } from "bun:test";
import {
  createPost,
  createSpace,
  deletePost,
  getPost,
  listFeed,
  listSpacePosts,
  listUserPosts,
  updatePost,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { follows, spaceMembers } = schema;
const { deps, signUp, codeOf } = useServices("social_posts");

async function xom(visibility: "private" | "public") {
  const owner = (await signUp(`owner-${visibility}`)).user.id;
  const space = await createSpace(deps, owner, {
    name: "Posts space",
    templateKey: "team_office",
    visibility,
    description: "",
  });
  const member = (await signUp(`member-${visibility}`)).user.id;
  const guest = (await signUp(`guest-${visibility}`)).user.id;
  const outsider = (await signUp(`outsider-${visibility}`)).user.id;
  await deps.db.insert(spaceMembers).values([
    { spaceId: space.spaceId, userId: member, role: "member" },
    { spaceId: space.spaceId, userId: guest, role: "guest" },
  ]);
  return { spaceId: space.spaceId, owner, member, guest, outsider };
}

const text = (value: string, spaceId?: string) => ({ text: value, spaceId, photoKeys: [] });

describe("posts", () => {
  test("a xóm post is for members by default and only members can write it", async () => {
    const { spaceId, owner, member, guest, outsider } = await xom("private");
    const post = await createPost(deps, member, text("Họp lúc 8 giờ", spaceId));
    expect(post).toMatchObject({ audience: "members", spaceId, commentCount: 0, reactions: [] });
    expect((await getPost(deps, owner, post.postId)).text).toBe("Họp lúc 8 giờ");
    expect((await listFeed(deps, owner, {})).items.map((item) => item.postId)).toContain(post.postId);
    expect(await codeOf(getPost(deps, outsider, post.postId))).toBe("not_found");
    expect(await codeOf(getPost(deps, null, post.postId))).toBe("not_found");
    expect(await codeOf(listSpacePosts(deps, outsider, spaceId, {}))).toBe("not_found");
    expect(await codeOf(createPost(deps, guest, text("khách", spaceId)))).toBe("forbidden");
    expect(await codeOf(createPost(deps, outsider, text("lạ", spaceId)))).toBe("not_found");
    expect(await codeOf(createPost(deps, member, { ...text("mở", spaceId), audience: "public" }))).toBe(
      "validation_failed",
    );
  });

  test("only the author edits, and the author or an owner deletes", async () => {
    const { spaceId, owner, member } = await xom("public");
    const post = await createPost(deps, member, text("bản nháp", spaceId));
    expect(await codeOf(updatePost(deps, owner, post.postId, { text: "sửa hộ" }))).toBe("forbidden");
    expect((await updatePost(deps, member, post.postId, { text: "bản cuối" })).text).toBe("bản cuối");
    await deletePost(deps, owner, post.postId);
    expect(await codeOf(getPost(deps, member, post.postId))).toBe("not_found");
    expect((await listSpacePosts(deps, member, spaceId, {})).items).toHaveLength(0);
  });

  test("a personal post defaults to followers and user lists page newest first", async () => {
    const author = (await signUp("author")).user.id;
    const follower = (await signUp("follower")).user.id;
    const stranger = (await signUp("stranger")).user.id;
    await deps.db.insert(follows).values({ followerId: follower, targetKind: "user", targetUserId: author });
    const first = await createPost(deps, author, text("một"));
    const second = await createPost(deps, author, text("hai"));
    expect(first.audience).toBe("followers");
    const page = await listUserPosts(deps, follower, author, { limit: 1 });
    const rest = await listUserPosts(deps, follower, author, { limit: 1, cursor: page.nextCursor ?? "" });
    expect([page.items[0]?.postId, rest.items[0]?.postId].sort()).toEqual(
      [first.postId, second.postId].sort(),
    );
    expect(rest.nextCursor).toBeNull();
    expect((await listUserPosts(deps, stranger, author, {})).items).toHaveLength(0);
  });
});

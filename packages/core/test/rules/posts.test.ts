import { describe, expect, test } from "bun:test";
import { type CanReadPostInput, canReadPost } from "#src/rules/posts.ts";

const base: CanReadPostInput = {
  viewerId: "viewer",
  authorId: "author",
  spaceId: null,
  audience: "public",
  spaceIsPrivate: false,
  isMember: false,
  viewerFollowsAuthor: false,
  authorFollowsViewer: false,
};
const can = (o: Partial<CanReadPostInput>) => canReadPost({ ...base, ...o });

describe("canReadPost: author", () => {
  test("author always reads own post, whatever the audience", () => {
    for (const audience of ["members", "public", "followers", "friends"] as const) {
      expect(can({ viewerId: "author", audience })).toBe(true);
      expect(can({ viewerId: "author", audience, spaceId: "s", spaceIsPrivate: true })).toBe(true);
    }
  });
});

describe("canReadPost: post in a space", () => {
  const inSpace = { spaceId: "s" };
  test("members: current members only", () => {
    expect(can({ ...inSpace, audience: "members", isMember: true })).toBe(true);
    expect(can({ ...inSpace, audience: "members", isMember: false })).toBe(false);
    // a public space does not open members-only posts
    expect(can({ ...inSpace, audience: "members", spaceIsPrivate: false })).toBe(false);
  });
  test("public: anyone if the space is not private", () => {
    expect(can({ ...inSpace, audience: "public", spaceIsPrivate: false })).toBe(true);
  });
  test("public in a space turned private behaves as members", () => {
    expect(can({ ...inSpace, audience: "public", spaceIsPrivate: true })).toBe(false);
    expect(can({ ...inSpace, audience: "public", spaceIsPrivate: true, isMember: true })).toBe(true);
  });
  test("following the author does not open a space post", () => {
    expect(can({ ...inSpace, audience: "members", viewerFollowsAuthor: true })).toBe(false);
  });
});

describe("canReadPost: personal post", () => {
  test("public: anyone", () => {
    expect(can({ audience: "public" })).toBe(true);
  });
  test("followers: followers of the author", () => {
    expect(can({ audience: "followers", viewerFollowsAuthor: true })).toBe(true);
    expect(can({ audience: "followers", viewerFollowsAuthor: false })).toBe(false);
    expect(can({ audience: "followers", authorFollowsViewer: true })).toBe(false);
  });
  test("friends: mutual follow", () => {
    expect(can({ audience: "friends", viewerFollowsAuthor: true, authorFollowsViewer: true })).toBe(true);
    expect(can({ audience: "friends", viewerFollowsAuthor: true })).toBe(false);
    expect(can({ audience: "friends", authorFollowsViewer: true })).toBe(false);
  });
  test("members is not a personal audience: only the author reads it", () => {
    expect(can({ audience: "members", isMember: true, viewerFollowsAuthor: true })).toBe(false);
  });
});

import { describe, expect, test } from "bun:test";
import {
  addReaction,
  createComment,
  createPost,
  createSpace,
  getPost,
  listComments,
  removeReaction,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { spaceMembers } = schema;
const { deps, signUp, codeOf } = useServices("social_reactions");

describe("reactions", () => {
  test("readers react once per emoji, outsiders cannot, and a reaction can be taken back", async () => {
    const owner = (await signUp("owner")).user.id;
    const space = await createSpace(deps, owner, {
      name: "Reactions space",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const member = (await signUp("member")).user.id;
    const outsider = (await signUp("outsider")).user.id;
    await deps.db.insert(spaceMembers).values({ spaceId: space.spaceId, userId: member, role: "member" });
    const post = await createPost(deps, owner, { text: "chào", spaceId: space.spaceId, photoKeys: [] });
    const like = { targetKind: "post" as const, targetId: post.postId, emoji: "👍" };

    await addReaction(deps, member, like);
    await addReaction(deps, member, like);
    expect((await getPost(deps, member, post.postId)).reactions).toEqual([
      { emoji: "👍", count: 1, mine: true },
    ]);
    expect(await codeOf(addReaction(deps, outsider, like))).toBe("not_found");

    const comment = await createComment(deps, member, {
      targetKind: "post",
      targetId: post.postId,
      text: "hay",
    });
    const onComment = { targetKind: "comment" as const, targetId: comment.commentId, emoji: "👍" };
    await addReaction(deps, owner, onComment);
    expect(await codeOf(addReaction(deps, outsider, onComment))).toBe("not_found");

    await removeReaction(deps, member, like);
    expect((await getPost(deps, member, post.postId)).reactions).toEqual([]);
  });

  test("the summary names the first two reactors and counts each person once", async () => {
    const author = (await signUp("author")).user.id;
    const people = [];
    for (const name of ["an", "binh", "chi"]) people.push((await signUp(name)).user);
    const [an, binh, chi] = people.map((user) => user.id) as [string, string, string];
    const post = await createPost(deps, author, { text: "chào", audience: "public", photoKeys: [] });
    const comment = await createComment(deps, author, {
      targetKind: "post",
      targetId: post.postId,
      text: "hay",
    });
    expect(post.reactionSummary).toEqual({ displayNames: [], total: 0 });
    expect(comment.reactionSummary).toEqual({ displayNames: [], total: 0 });

    const targets = [
      { targetKind: "post" as const, targetId: post.postId },
      { targetKind: "comment" as const, targetId: comment.commentId },
    ];
    for (const target of targets) {
      await addReaction(deps, an, { ...target, emoji: "👍" });
      await addReaction(deps, an, { ...target, emoji: "❤️" });
      await addReaction(deps, binh, { ...target, emoji: "👍" });
      await addReaction(deps, chi, { ...target, emoji: "👍" });
    }

    const summary = { displayNames: people.slice(0, 2).map((user) => user.displayName), total: 3 };
    const reactions = [
      { emoji: "👍", count: 3, mine: true },
      { emoji: "❤️", count: 1, mine: false },
    ];
    const query = { targetKind: "post" as const, targetId: post.postId };
    expect(await getPost(deps, chi, post.postId)).toMatchObject({ reactions, reactionSummary: summary });
    expect((await listComments(deps, chi, query)).items).toMatchObject([
      { reactions, reactionSummary: summary },
    ]);

    await removeReaction(deps, an, { targetKind: "post", targetId: post.postId, emoji: "👍" });
    expect((await getPost(deps, null, post.postId)).reactionSummary).toEqual(summary);
    await removeReaction(deps, an, { targetKind: "post", targetId: post.postId, emoji: "❤️" });
    expect((await getPost(deps, null, post.postId)).reactionSummary).toEqual({
      displayNames: people.slice(1).map((user) => user.displayName),
      total: 2,
    });
  });

  test("names stay hidden from people who cannot read the target", async () => {
    const writer = (await signUp("writer")).user.id;
    const stranger = (await signUp("stranger")).user.id;
    const post = await createPost(deps, writer, { text: "riêng", audience: "followers", photoKeys: [] });
    await addReaction(deps, writer, { targetKind: "post", targetId: post.postId, emoji: "👍" });
    const query = { targetKind: "post" as const, targetId: post.postId };
    for (const viewer of [stranger, null]) {
      expect(await codeOf(getPost(deps, viewer, post.postId))).toBe("not_found");
      expect(await codeOf(listComments(deps, viewer, query))).toBe("not_found");
    }
  });
});

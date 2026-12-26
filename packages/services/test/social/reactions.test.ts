import { describe, expect, test } from "bun:test";
import { Comment, Post } from "@xom/protocol";
import { eq } from "drizzle-orm";
import {
  addReaction,
  createComment,
  createPost,
  createSpace,
  getPost,
  listComments,
  listFeed,
  listUserPosts,
  removeReaction,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { spaceMembers, users } = schema;
const { deps, signUp, codeOf } = useServices("social_reactions");

describe("reactions", () => {
  test("a public post counts people across emoji and keeps per-emoji counts viewer-specific", async () => {
    const owner = (await signUp("author")).user;
    const other = (await signUp("reader")).user;
    const post = await createPost(deps, owner.id, { text: "News", audience: "public", photoKeys: [] });
    expect(Post.parse(post).reactionSummary).toEqual({ displayNames: [], total: 0 });
    const target = { targetKind: "post" as const, targetId: post.postId };
    await addReaction(deps, owner.id, { ...target, emoji: "👍" });
    await addReaction(deps, owner.id, { ...target, emoji: "🎉" });
    await addReaction(deps, other.id, { ...target, emoji: "👍" });
    const own = Post.parse(await getPost(deps, owner.id, post.postId));
    expect(own.reactionSummary.total).toBe(2);
    expect(own.reactionSummary.displayNames.toSorted()).toEqual(
      [owner.displayName, other.displayName].sort(),
    );
    expect(own.reactions).toContainEqual({ emoji: "👍", count: 2, mine: true });
    expect(own.reactions).toContainEqual({ emoji: "🎉", count: 1, mine: true });
    const anonymous = await getPost(deps, null, post.postId);
    expect(anonymous.reactionSummary).toEqual(own.reactionSummary);
    expect(anonymous.reactions.every((entry) => !entry.mine)).toBe(true);

    await removeReaction(deps, owner.id, { ...target, emoji: "👍" });
    expect((await getPost(deps, null, post.postId)).reactionSummary.total).toBe(2);
    await removeReaction(deps, owner.id, { ...target, emoji: "🎉" });
    expect((await getPost(deps, null, post.postId)).reactionSummary).toEqual({
      displayNames: [other.displayName],
      total: 1,
    });
  });

  test("feed and profile summaries count distinct IDs even when display names match", async () => {
    const author = (await signUp("writer")).user;
    const first = await createPost(deps, author.id, { text: "First", audience: "public", photoKeys: [] });
    const second = await createPost(deps, author.id, { text: "Second", audience: "public", photoKeys: [] });
    for (const label of ["one", "two", "three"]) {
      const { user } = await signUp(label);
      await deps.db.update(users).set({ displayName: "Sam" }).where(eq(users.id, user.id));
      await addReaction(deps, user.id, { targetKind: "post", targetId: first.postId, emoji: "👍" });
    }
    await addReaction(deps, author.id, { targetKind: "post", targetId: second.postId, emoji: "👍" });
    for (const page of [
      await listFeed(deps, author.id, {}),
      await listUserPosts(deps, null, author.id, {}),
    ]) {
      expect(page.items.find((item) => item.postId === first.postId)).toMatchObject({
        reactionSummary: { displayNames: ["Sam", "Sam"], total: 3 },
        reactions: [{ emoji: "👍", count: 3, mine: false }],
      });
      expect(page.items.find((item) => item.postId === second.postId)?.reactionSummary).toEqual({
        displayNames: [author.displayName],
        total: 1,
      });
    }
  });

  test("comments on one page have independent summaries and respect the parent audience", async () => {
    const author = (await signUp("private")).user;
    const outsider = (await signUp("outsider")).user;
    const post = await createPost(deps, author.id, { text: "For followers", photoKeys: [] });
    const target = { targetKind: "post" as const, targetId: post.postId };
    const first = await createComment(deps, author.id, { ...target, text: "First" });
    const second = await createComment(deps, author.id, { ...target, text: "Second" });
    expect(Comment.parse(first).reactionSummary).toEqual({ displayNames: [], total: 0 });
    for (const emoji of ["👍", "🎉"]) {
      await addReaction(deps, author.id, { targetKind: "comment", targetId: first.commentId, emoji });
    }
    const page = await listComments(deps, author.id, target);
    const reacted = Comment.parse(page.items.find((item) => item.commentId === first.commentId));
    expect(reacted.reactionSummary).toEqual({ displayNames: [author.displayName], total: 1 });
    expect(reacted.reactions).toHaveLength(2);
    expect(page.items.find((item) => item.commentId === second.commentId)?.reactionSummary).toEqual({
      displayNames: [],
      total: 0,
    });
    expect((await getPost(deps, author.id, post.postId)).reactionSummary.total).toBe(0);
    for (const viewer of [outsider.id, null]) {
      expect(await codeOf(getPost(deps, viewer, post.postId))).toBe("not_found");
      expect(await codeOf(listComments(deps, viewer, target))).toBe("not_found");
    }
  });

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
});

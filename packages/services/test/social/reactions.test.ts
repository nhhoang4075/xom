import { describe, expect, test } from "bun:test";
import { addReaction, createComment, createPost, createSpace, getPost, removeReaction } from "#src/index.ts";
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
});

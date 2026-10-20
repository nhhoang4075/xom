/** feedPage and its SQL read predicate. Real Postgres, suffix `social_feed`. */
import { describe, expect, test } from "bun:test";
import { canReadPost } from "@xom/core/rules";
import { and, eq, isNull, sql } from "drizzle-orm";
import { feedPage, readablePostCondition } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("social_feed");
const s = schema;

describe("feed", () => {
  test("cursor pagination over followed users and spaces", async () => {
    const me = await makeUser(deps.db, "feed");
    const friend = await makeUser(deps.db, "feed");
    const stranger = await makeUser(deps.db, "feed");
    const spaceId = await makeSpace(deps.db, stranger);
    await deps.db.update(s.spaces).set({ visibility: "public" }).where(eq(s.spaces.id, spaceId));
    await deps.db.insert(s.follows).values({ followerId: me, targetKind: "user", targetUserId: friend });
    await deps.db.insert(s.follows).values({ followerId: me, targetKind: "space", targetSpaceId: spaceId });
    const base = Date.parse("2026-10-01T00:00:00Z");
    const mine: string[] = [];
    for (let i = 0; i < 25; i++) {
      const author = [me, friend, stranger][i % 3] as string;
      const inSpace = author === stranger && i % 2 === 0;
      const [p] = await deps.db
        .insert(s.posts)
        .values({
          authorId: author,
          spaceId: inSpace ? spaceId : null,
          audience: inSpace ? "public" : "followers",
          body: `#${i}`,
          createdAt: new Date(base + (i % 5) * 1000),
        })
        .returning();
      if (author !== stranger || inSpace) mine.push(p?.id as string);
    }
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page: Awaited<ReturnType<typeof feedPage>> = await feedPage(deps, me, { cursor, limit: 4 });
      seen.push(...page.posts.map((p) => p.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen.length).toBe(mine.length);
    expect(new Set(seen).size).toBe(seen.length);
    expect(new Set(seen)).toEqual(new Set(mine));
  });

  test("audience: what happens in a space stays in the space", async () => {
    const me = await makeUser(deps.db, "aud");
    const owner = await makeUser(deps.db, "aud");
    const friend = await makeUser(deps.db, "aud");
    const spaceId = await makeSpace(deps.db, owner);
    // me follows the space and both people; friend follows me back, owner does not
    await deps.db.insert(s.follows).values([
      { followerId: me, targetKind: "space", targetSpaceId: spaceId },
      { followerId: me, targetKind: "user", targetUserId: owner },
      { followerId: me, targetKind: "user", targetUserId: friend },
      { followerId: friend, targetKind: "user", targetUserId: me },
    ]);
    const post = async (
      authorId: string,
      audience: "members" | "public" | "followers" | "friends",
      inSpace = false,
    ) => {
      const [p] = await deps.db
        .insert(s.posts)
        .values({ authorId, audience, spaceId: inSpace ? spaceId : null, body: audience })
        .returning();
      return p?.id as string;
    };
    const membersOnly = await post(owner, "members", true);
    const publicInPrivate = await post(owner, "public", true);
    const ownerFollowers = await post(owner, "followers");
    const ownerFriends = await post(owner, "friends");
    const friendFriends = await post(friend, "friends");
    const ids = async () => new Set((await feedPage(deps, me, { limit: 50 })).posts.map((p) => p.id));

    // not a member, space private: nothing from inside the space
    let seen = await ids();
    expect(seen.has(membersOnly)).toBe(false);
    expect(seen.has(publicInPrivate)).toBe(false);
    expect(seen.has(ownerFollowers)).toBe(true);
    expect(seen.has(ownerFriends)).toBe(false); // owner does not follow me back
    expect(seen.has(friendFriends)).toBe(true);

    // space turns public: only the post its author made public leaks out
    await deps.db.update(s.spaces).set({ visibility: "public" }).where(eq(s.spaces.id, spaceId));
    seen = await ids();
    expect(seen.has(publicInPrivate)).toBe(true);
    expect(seen.has(membersOnly)).toBe(false);

    // joining the space shows members-only posts, even without following the space
    await deps.db
      .delete(s.follows)
      .where(sql`${s.follows.followerId} = ${me} AND ${s.follows.targetSpaceId} = ${spaceId}`);
    await deps.db.insert(s.spaceMembers).values({ spaceId, userId: me, role: "member" });
    expect((await ids()).has(membersOnly)).toBe(true);
  });
});

describe("SQL read predicate equals core canReadPost", () => {
  test("posts x viewers matrix", async () => {
    const author = await makeUser(deps.db, "mx");
    const viewers = {
      author,
      stranger: await makeUser(deps.db, "mx"),
      follower: await makeUser(deps.db, "mx"), // follows author
      mutual: await makeUser(deps.db, "mx"), // follows author, author follows back
      followedByAuthor: await makeUser(deps.db, "mx"), // author follows them, they do not follow back
      member: await makeUser(deps.db, "mx"), // member of both spaces
    };
    const privateSpace = await makeSpace(deps.db, author);
    const publicSpace = await makeSpace(deps.db, author);
    await deps.db.update(s.spaces).set({ visibility: "public" }).where(eq(s.spaces.id, publicSpace));
    await deps.db.insert(s.spaceMembers).values([
      { spaceId: privateSpace, userId: viewers.member, role: "member" },
      { spaceId: publicSpace, userId: viewers.member, role: "member" },
    ]);
    await deps.db.insert(s.follows).values([
      { followerId: viewers.follower, targetKind: "user", targetUserId: author },
      { followerId: viewers.mutual, targetKind: "user", targetUserId: author },
      { followerId: author, targetKind: "user", targetUserId: viewers.mutual },
      { followerId: author, targetKind: "user", targetUserId: viewers.followedByAuthor },
    ]);

    // every shape the table allows (check constraints forbid the rest)
    const shapes = [
      { spaceId: privateSpace, audience: "members" },
      { spaceId: privateSpace, audience: "public" },
      { spaceId: publicSpace, audience: "members" },
      { spaceId: publicSpace, audience: "public" },
      { spaceId: null, audience: "followers" },
      { spaceId: null, audience: "friends" },
      { spaceId: null, audience: "public" },
    ] as const;
    const postRows = [];
    for (const sh of shapes) {
      const [p] = await deps.db
        .insert(s.posts)
        .values({ authorId: author, spaceId: sh.spaceId, audience: sh.audience, body: sh.audience })
        .returning();
      postRows.push(p as NonNullable<typeof p>);
    }
    const ids = postRows.map((p) => p.id);
    const spaceRows = await deps.db.select().from(s.spaces);
    const privateIds = new Set(spaceRows.filter((r) => r.visibility === "private").map((r) => r.id));
    const memberRows = await deps.db.select().from(s.spaceMembers);
    const followRows = await deps.db.select().from(s.follows);
    const follows = (a: string, b: string) =>
      followRows.some((f) => f.followerId === a && f.targetKind === "user" && f.targetUserId === b);

    let allowed = 0;
    for (const [name, viewerId] of Object.entries(viewers)) {
      const viaSql = await deps.db
        .select({ id: s.posts.id })
        .from(s.posts)
        .where(and(isNull(s.posts.deletedAt), readablePostCondition(viewerId)));
      const sqlSet = new Set(viaSql.map((r) => r.id).filter((id) => ids.includes(id)));
      const coreSet = new Set(
        postRows
          .filter((p) =>
            canReadPost({
              viewerId,
              authorId: p.authorId,
              spaceId: p.spaceId,
              audience: p.audience,
              spaceIsPrivate: p.spaceId !== null && privateIds.has(p.spaceId),
              isMember:
                p.spaceId !== null &&
                memberRows.some((m) => m.spaceId === p.spaceId && m.userId === viewerId),
              viewerFollowsAuthor: follows(viewerId, p.authorId),
              authorFollowsViewer: follows(p.authorId, viewerId),
            }),
          )
          .map((p) => p.id),
      );
      expect({ viewer: name, ids: [...sqlSet].sort() }).toEqual({ viewer: name, ids: [...coreSet].sort() });
      allowed += coreSet.size;
    }
    // sanity: the matrix is not trivially all-allowed or all-denied
    expect(allowed).toBeGreaterThan(0);
    expect(allowed).toBeLessThan(ids.length * Object.keys(viewers).length);
  });
});

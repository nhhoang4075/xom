/** follows and unfollows with cursor pagination. Real Postgres, suffix `social_follows`. */
import { describe, expect, test } from "bun:test";
import { and, eq } from "drizzle-orm";
import { AppError, follow, getProfile, listFollowers, listFollowing, unfollow } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("social_follows");
const s = schema;

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return e instanceof AppError ? e.code : `other:${String(e)}`;
  }
  return "no error";
}

describe("follows", () => {
  test("follow, unfollow, validation guards, cursor pagination and deleted user sync", async () => {
    const aId = await makeUser(deps.db, "alice");
    const bId = await makeUser(deps.db, "bob");
    const cId = await makeUser(deps.db, "charlie");
    const dId = await makeUser(deps.db, "david");

    // 1. Target is space -> validation_failed
    expect(await codeOf(follow(deps, aId, "space", aId))).toBe("validation_failed");
    expect(await codeOf(unfollow(deps, aId, "space", aId))).toBe("validation_failed");

    // 2. Self follow -> validation_failed
    expect(await codeOf(follow(deps, aId, "user", aId))).toBe("validation_failed");

    // 3. Unknown user -> not_found
    expect(await codeOf(follow(deps, aId, "user", "0194d6c0-0000-7000-8000-000000000000"))).toBe("not_found");

    // 4. Follow and idempotent repeat
    await follow(deps, aId, "user", bId);
    await follow(deps, aId, "user", bId); // twice: no error

    const rows = await deps.db
      .select()
      .from(s.follows)
      .where(and(eq(s.follows.followerId, aId), eq(s.follows.targetUserId, bId)));
    expect(rows).toHaveLength(1);

    // 5. Unfollow when followed and when not followed
    await unfollow(deps, aId, "user", bId);
    await unfollow(deps, aId, "user", bId); // unfollow when not followed: 204 no error

    const rowsAfter = await deps.db
      .select()
      .from(s.follows)
      .where(and(eq(s.follows.followerId, aId), eq(s.follows.targetUserId, bId)));
    expect(rowsAfter).toHaveLength(0);

    // 6. Pagination & deleted user
    // b, c, d follow a
    const baseTime = Date.parse("2026-10-20T10:00:00Z");
    await deps.db
      .insert(s.follows)
      .values({ followerId: bId, targetKind: "user", targetUserId: aId, createdAt: new Date(baseTime) });
    await deps.db.insert(s.follows).values({
      followerId: cId,
      targetKind: "user",
      targetUserId: aId,
      createdAt: new Date(baseTime + 1000),
    });
    await deps.db.insert(s.follows).values({
      followerId: dId,
      targetKind: "user",
      targetUserId: aId,
      createdAt: new Date(baseTime + 2000),
    });

    // listFollowers page 1 (limit 2)
    const followersP1 = await listFollowers(deps, aId, { limit: 2 });
    expect(followersP1.items).toHaveLength(2);
    expect(followersP1.items[0]?.userId).toBe(dId); // newest first
    expect(followersP1.items[1]?.userId).toBe(cId);
    expect(followersP1.nextCursor).not.toBeNull();

    // listFollowers page 2
    const followersP2 = await listFollowers(deps, aId, {
      limit: 2,
      cursor: followersP1.nextCursor!,
    });
    expect(followersP2.items).toHaveLength(1);
    expect(followersP2.items[0]?.userId).toBe(bId);
    expect(followersP2.nextCursor).toBeNull();

    // listFollowing for b (b follows a)
    const followingB = await listFollowing(deps, bId, { limit: 10 });
    expect(followingB.items).toHaveLength(1);
    expect(followingB.items[0]).toMatchObject({
      targetKind: "user",
      targetId: aId,
    });
    expect(followingB.items[0]?.handle).toBeTruthy();

    // Check profile followerCount matches followers list
    const [userA] = await deps.db.select().from(s.users).where(eq(s.users.id, aId)).limit(1);
    const profileA = await getProfile(deps, userA!.handle);
    expect(profileA.followerCount).toBe(3);

    // Soft deleted user d does not appear in followers and is not counted in getProfile
    await deps.db.update(s.users).set({ deletedAt: new Date() }).where(eq(s.users.id, dId));

    const followersAfterDelete = await listFollowers(deps, aId, { limit: 10 });
    expect(followersAfterDelete.items.some((u) => u.userId === dId)).toBe(false);
    expect(followersAfterDelete.items).toHaveLength(2);

    const profileAAfterDelete = await getProfile(deps, userA!.handle);
    expect(profileAAfterDelete.followerCount).toBe(2);

    // Invalid cursor or tampered cursor throws validation_failed
    expect(await codeOf(listFollowers(deps, aId, { limit: 10, cursor: "invalid.cursor" }))).toBe(
      "validation_failed",
    );
    expect(
      await codeOf(listFollowers(deps, aId, { limit: 10, cursor: `${followersP1.nextCursor!}tampered` })),
    ).toBe("validation_failed");
  });
});

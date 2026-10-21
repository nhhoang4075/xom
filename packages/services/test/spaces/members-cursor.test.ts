/** listMembers pagination with signed cursors. Real Postgres, own database suffix `members_cursor`. */
import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { feedPage, listMembers } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, codeOf } = useServices("members_cursor");

describe("member cursor", () => {
  test("oldest first, no repeat or miss across pages (ties included), usable 2 hours later", async () => {
    const owner = await makeUser(deps.db, "mc");
    const spaceId = await makeSpace(deps.db, owner);
    await deps.db
      .update(schema.spaceMembers)
      .set({ createdAt: new Date("2026-10-01T00:00:00Z") })
      .where(eq(schema.spaceMembers.spaceId, spaceId));
    const others: string[] = [];
    for (let i = 0; i < 4; i++) others.push(await makeUser(deps.db, "mc"));
    // two joined at the same instant (tie broken by user id), two later
    const times = [
      "2026-10-01T01:00:00Z",
      "2026-10-01T01:00:00Z",
      "2026-10-01T02:00:00Z",
      "2026-10-01T03:00:00Z",
    ];
    await deps.db.insert(schema.spaceMembers).values(
      others.map((userId, i) => ({
        spaceId,
        userId,
        role: "member" as const,
        createdAt: new Date(times[i] as string),
      })),
    );

    const seen: string[] = [];
    const p1 = await listMembers(deps, owner, spaceId, { limit: 2 });
    seen.push(...p1.items.map((m) => m.user.userId));
    expect(p1.nextCursor).not.toBeNull();
    clock.advance(2 * 3600 * 1000); // the cursor has no expiry
    const p2 = await listMembers(deps, owner, spaceId, { limit: 2, cursor: p1.nextCursor as string });
    seen.push(...p2.items.map((m) => m.user.userId));
    const p3 = await listMembers(deps, owner, spaceId, { limit: 2, cursor: p2.nextCursor as string });
    seen.push(...p3.items.map((m) => m.user.userId));
    expect(p3.nextCursor).toBeNull();

    expect(seen[0]).toBe(owner); // oldest first
    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    const [o0, o1, o2, o3] = others as [string, string, string, string];
    expect(seen.slice(1, 3)).toEqual([o0, o1].sort());
    expect(seen.slice(3)).toEqual([o2, o3]);
  });

  test("tampered cursor and cursors of the other list are validation_failed", async () => {
    const owner = await makeUser(deps.db, "mc");
    const spaceId = await makeSpace(deps.db, owner);
    const extra = await makeUser(deps.db, "mc");
    await deps.db.insert(schema.spaceMembers).values({ spaceId, userId: extra, role: "member" });
    const page = await listMembers(deps, owner, spaceId, { limit: 1 });
    const c = page.nextCursor as string;
    const bad = c.slice(0, 3) + (c[3] === "A" ? "B" : "A") + c.slice(4);
    expect(await codeOf(listMembers(deps, owner, spaceId, { limit: 1, cursor: bad }))).toBe(
      "validation_failed",
    );

    // a feed cursor is refused by listMembers, and a member cursor by feedPage
    await deps.db.insert(schema.posts).values([
      { authorId: owner, audience: "public", body: "a" },
      { authorId: owner, audience: "public", body: "b" },
    ]);
    const feed = await feedPage(deps, owner, { limit: 1 });
    expect(feed.nextCursor).not.toBeNull();
    expect(
      await codeOf(listMembers(deps, owner, spaceId, { limit: 1, cursor: feed.nextCursor as string })),
    ).toBe("validation_failed");
    expect(await codeOf(feedPage(deps, owner, { cursor: c, limit: 1 }))).toBe("validation_failed");
  });
});

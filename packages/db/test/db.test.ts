/**
 * Real Postgres tests. Owns the database `xom_contract_test` (dropped and recreated each run).
 * TEST_DATABASE_ADMIN_URL (default postgres://localhost:5432/postgres) must be able to CREATE DATABASE.
 * TEST_DB_NAME (default xom_contract_test): use a different name per worktree when tests run in parallel.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { SQL } from "bun";
import { eq, sql } from "drizzle-orm";
import { createDb, type Db } from "../src/client.ts";
import { runMigrations } from "../src/migrate.ts";
import {
  adjustWallet,
  feedPage,
  findUnbalancedWallets,
  grantReward,
  InsufficientFundsError,
  purchaseSpaceItem,
} from "../src/queries/index.ts";
import * as s from "../src/schema/index.ts";
import { furnitureToRow, loadCatalogRows, seedItems, wearableToRow } from "../src/seed/items.ts";

const DB_NAME = process.env.TEST_DB_NAME ?? "xom_contract_test";
const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const URL = ADMIN_URL.replace(/\/[^/]*$/, `/${DB_NAME}`);

let db: Db;
let close: () => Promise<void>;
let raw: SQL;

/** Postgres error code of a failed drizzle/Bun.sql call. */
async function pgCode(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    const err = e as { errno?: string; code?: string; cause?: { errno?: string } };
    return err.cause?.errno ?? err.errno ?? err.code ?? "unknown";
  }
  return "no error";
}

const uid = () => Bun.randomUUIDv7();
let n = 0;
async function makeUser(name = "user") {
  const id = uid();
  n++;
  await db
    .insert(s.users)
    .values({ id, handle: `${name}_${n}`, email: `${name}${n}@ex.vn`, displayName: name });
  return id;
}
async function makeSpace(ownerId: string) {
  const spaceId = uid();
  await db.transaction(async (tx) => {
    await tx
      .insert(s.spaces)
      .values({ id: spaceId, name: "Xóm test", templateKey: "team_office", createdBy: ownerId });
    await tx.insert(s.spaceMembers).values({ spaceId, userId: ownerId, role: "owner" });
  });
  const [zone] = await db
    .insert(s.zones)
    .values({ spaceId, zoneKey: "meeting-a", name: "Phòng họp A" })
    .returning();
  return { spaceId, zoneId: zone!.id };
}

beforeAll(async () => {
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB_NAME}`);
  await admin.close();
  await runMigrations(URL);
  ({ db, close } = createDb(URL, { max: 10 }));
  raw = new SQL(URL, { max: 2 });
  await seedItems(db, await loadCatalogRows());
});

afterAll(async () => {
  await close?.();
  await raw?.close();
});

describe("migrations", () => {
  test("apply from scratch: every glossary table exists", async () => {
    const rows =
      await raw`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY 1`;
    const names = rows.map((r: { table_name: string }) => r.table_name);
    const expected = [
      "users",
      "user_settings",
      "auth_identities",
      "refresh_tokens",
      "login_tokens",
      "connection_tokens",
      "follows",
      "posts",
      "comments",
      "reactions",
      "notifications",
      "spaces",
      "space_members",
      "space_invites",
      "space_areas",
      "zones",
      "zone_access",
      "items",
      "space_items",
      "user_items",
      "wallets",
      "ledger_entries",
      "votes",
      "vote_ballots",
      "focus_sessions",
      "zone_visits",
      "gatherings",
      "gathering_members",
      "thanks",
      "streaks",
      "quests",
      "quest_progress",
      "trees",
      "guestbook_entries",
      "meetups",
      "meetup_rsvps",
      "meetup_attendance",
      "collab_docs",
      "files",
      "file_opens",
      "chat_messages",
      "reports",
      "space_bans",
      "push_subscriptions",
    ];
    for (const t of expected) expect(names).toContain(t);
    expect(names.length).toBe(expected.length);
  });

  test("re-running migrations is a no-op", async () => {
    await runMigrations(URL);
  });

  test("uuidv7() default works for SQL-only writers", async () => {
    const [r] =
      await raw`INSERT INTO users (handle, email, display_name) VALUES ('sql_writer', 'sql@ex.vn', 'SQL') RETURNING id`;
    expect(r.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  test("jsonb is stored as a JSON value, not a string", async () => {
    const u = await makeUser("look");
    await db
      .update(s.users)
      .set({ look: { hair: "hair_bob_brown" } })
      .where(eq(s.users.id, u));
    const [r] = await raw`SELECT jsonb_typeof(look) AS t, look->>'hair' AS hair FROM users WHERE id = ${u}`;
    expect(r).toEqual({ t: "object", hair: "hair_bob_brown" });
  });
});

describe("constraints", () => {
  test("handle format and uniqueness", async () => {
    expect(
      await pgCode(db.insert(s.users).values({ handle: "Bad Handle", email: "x1@ex.vn", displayName: "x" })),
    ).toBe("23514");
    const u = await makeUser("dup");
    const [row] = await db.select().from(s.users).where(eq(s.users.id, u));
    expect(
      await pgCode(db.insert(s.users).values({ handle: row!.handle, email: "x2@ex.vn", displayName: "x" })),
    ).toBe("23505");
  });

  test("space needs exactly one owner", async () => {
    const a = await makeUser("own");
    const b = await makeUser("own");
    // no owner at commit
    expect(
      await pgCode(
        db.transaction(async (tx) => {
          await tx.insert(s.spaces).values({ name: "x", templateKey: "team_office", createdBy: a });
        }),
      ),
    ).toBe("23000");
    const { spaceId } = await makeSpace(a);
    // second owner
    expect(await pgCode(db.insert(s.spaceMembers).values({ spaceId, userId: b, role: "owner" }))).toBe(
      "23505",
    );
    // demoting the only owner fails at commit
    expect(
      await pgCode(
        db.update(s.spaceMembers).set({ role: "admin" }).where(eq(s.spaceMembers.spaceId, spaceId)),
      ),
    ).toBe("23000");
    // transfer inside one transaction works
    await db.insert(s.spaceMembers).values({ spaceId, userId: b, role: "admin" });
    await db.transaction(async (tx) => {
      await tx
        .update(s.spaceMembers)
        .set({ role: "admin" })
        .where(sql`space_id = ${spaceId} AND user_id = ${a}`);
      await tx
        .update(s.spaceMembers)
        .set({ role: "owner" })
        .where(sql`space_id = ${spaceId} AND user_id = ${b}`);
    });
    // deleting the whole space is fine
    await db.delete(s.spaces).where(eq(s.spaces.id, spaceId));
  });

  test("zones: zone_key unique per space; zone_access unique", async () => {
    const u = await makeUser("z");
    const { spaceId, zoneId } = await makeSpace(u);
    expect(await pgCode(db.insert(s.zones).values({ spaceId, zoneKey: "meeting-a", name: "B" }))).toBe(
      "23505",
    );
    await db.insert(s.zoneAccess).values({ zoneId, userId: u });
    expect(await pgCode(db.insert(s.zoneAccess).values({ zoneId, userId: u }))).toBe("23505");
  });

  test("wallet balance can never be negative; ledger key unique; ledger append-only", async () => {
    const u = await makeUser("w");
    const [w] = await db
      .insert(s.wallets)
      .values({ ownerKind: "user", userId: u, currency: "xu" })
      .returning();
    expect(await pgCode(db.update(s.wallets).set({ balance: -1 }).where(eq(s.wallets.id, w!.id)))).toBe(
      "23514",
    );
    expect(await pgCode(db.insert(s.wallets).values({ ownerKind: "space", userId: u, currency: "xp" }))).toBe(
      "23514",
    );
    const e = {
      walletId: w!.id,
      delta: 5,
      balanceAfter: 5,
      reason: "focus" as const,
      idempotencyKey: "focus:abcdef01:user",
    };
    await db.insert(s.ledgerEntries).values(e);
    await db.update(s.wallets).set({ balance: 5, lifetimeEarned: 5 }).where(eq(s.wallets.id, w!.id));
    expect(await pgCode(db.insert(s.ledgerEntries).values(e))).toBe("23505");
    expect(
      await pgCode(db.update(s.ledgerEntries).set({ delta: 500 }).where(eq(s.ledgerEntries.walletId, w!.id))),
    ).toBe("23000");
  });

  test("files: cabinet (zone null) or shelf of a zone in the SAME space; chat files go to cabinet", async () => {
    const u = await makeUser("f");
    const one = await makeSpace(u);
    const two = await makeSpace(u);
    const base = { name: "de-cuong.pdf", sizeBytes: 1000, mime: "application/pdf", uploadedBy: u };
    await db.insert(s.files).values({ ...base, spaceId: one.spaceId, objectKey: `k/${uid()}` }); // cabinet
    await db
      .insert(s.files)
      .values({ ...base, spaceId: one.spaceId, zoneId: one.zoneId, objectKey: `k/${uid()}` }); // shelf
    expect(
      await pgCode(
        db
          .insert(s.files)
          .values({ ...base, spaceId: one.spaceId, zoneId: two.zoneId, objectKey: `k/${uid()}` }),
      ),
    ).toBe("23503");
    expect(
      await pgCode(
        db.insert(s.files).values({
          ...base,
          spaceId: one.spaceId,
          zoneId: one.zoneId,
          source: "chat",
          objectKey: `k/${uid()}`,
        }),
      ),
    ).toBe("23514");
  });

  test("file_opens keyed by (file, user)", async () => {
    const u = await makeUser("fo");
    const { spaceId } = await makeSpace(u);
    const [f] = await db
      .insert(s.files)
      .values({ spaceId, name: "a.png", sizeBytes: 1, mime: "image/png", objectKey: `k/${uid()}` })
      .returning();
    await db.insert(s.fileOpens).values({ fileId: f!.id, userId: u });
    expect(await pgCode(db.insert(s.fileOpens).values({ fileId: f!.id, userId: u }))).toBe("23505");
  });

  test("chat channel must match its reference columns", async () => {
    const a = await makeUser("c");
    const b = await makeUser("c");
    const { spaceId, zoneId } = await makeSpace(a);
    await db.insert(s.chatMessages).values({ channel: "space", spaceId, authorId: a, body: "chào" });
    await db
      .insert(s.chatMessages)
      .values({ channel: "zone", spaceId, zoneId, authorId: a, body: "chào phòng" });
    const [lo, hi] = [a, b].sort();
    await db
      .insert(s.chatMessages)
      .values({ channel: "dm", dmUserLow: lo, dmUserHigh: hi, authorId: a, body: "hi" });
    expect(
      await pgCode(db.insert(s.chatMessages).values({ channel: "zone", spaceId, authorId: a, body: "x" })),
    ).toBe("23514");
    expect(
      await pgCode(
        db.insert(s.chatMessages).values({ channel: "space", spaceId, zoneId, authorId: a, body: "x" }),
      ),
    ).toBe("23514");
    expect(
      await pgCode(
        db
          .insert(s.chatMessages)
          .values({ channel: "dm", dmUserLow: hi, dmUserHigh: lo, authorId: a, body: "x" }),
      ),
    ).toBe("23514");
    expect(
      await pgCode(db.insert(s.chatMessages).values({ channel: "space", spaceId, authorId: a, body: "" })),
    ).toBe("23514");
  });

  test("follows.target_kind matches target column; no self-follow; no duplicates", async () => {
    const a = await makeUser("fl");
    const b = await makeUser("fl");
    const { spaceId } = await makeSpace(a);
    await db.insert(s.follows).values({ followerId: a, targetKind: "user", targetUserId: b });
    await db.insert(s.follows).values({ followerId: a, targetKind: "space", targetSpaceId: spaceId });
    expect(
      await pgCode(db.insert(s.follows).values({ followerId: a, targetKind: "user", targetUserId: b })),
    ).toBe("23505");
    expect(
      await pgCode(db.insert(s.follows).values({ followerId: a, targetKind: "space", targetUserId: b })),
    ).toBe("23514");
    expect(
      await pgCode(db.insert(s.follows).values({ followerId: a, targetKind: "user", targetUserId: a })),
    ).toBe("23514");
  });

  test("comment target is polymorphic with exactly one target", async () => {
    const a = await makeUser("cm");
    const [p] = await db
      .insert(s.posts)
      .values({ authorId: a, body: "bài", audience: "followers" })
      .returning();
    await db.insert(s.comments).values({ authorId: a, targetKind: "post", postId: p!.id, body: "ok" });
    expect(
      await pgCode(
        db.insert(s.comments).values({ authorId: a, targetKind: "file", postId: p!.id, body: "x" }),
      ),
    ).toBe("23514");
    expect(await pgCode(db.insert(s.comments).values({ authorId: a, targetKind: "post", body: "x" }))).toBe(
      "23514",
    );
  });

  test("one live recap per source; deleting it frees the source", async () => {
    const a = await makeUser("rc");
    const b = await makeUser("rc");
    const ref = {
      kind: "recap" as const,
      audience: "followers" as const,
      recapRefKind: "gathering",
      recapRefId: uid(),
    };
    const [first] = await db
      .insert(s.posts)
      .values({ authorId: a, body: "tối nay", ...ref })
      .returning();
    expect(await pgCode(db.insert(s.posts).values({ authorId: b, body: "trùng", ...ref }))).toBe("23505");
    await db.update(s.posts).set({ deletedAt: new Date() }).where(eq(s.posts.id, first!.id));
    expect(await pgCode(db.insert(s.posts).values({ authorId: b, body: "đăng lại", ...ref }))).toBe(
      "no error",
    );
    expect(
      await pgCode(
        db.insert(s.posts).values({ authorId: a, body: "thiếu nguồn", kind: "recap", audience: "followers" }),
      ),
    ).toBe("23514");
  });

  test("meetup rsvp unique per (meetup, user); time order", async () => {
    const a = await makeUser("m");
    const { spaceId, zoneId } = await makeSpace(a);
    const t0 = new Date("2026-11-01T12:00:00Z");
    const t1 = new Date("2026-11-01T13:00:00Z");
    expect(
      await pgCode(
        db.insert(s.meetups).values({ spaceId, hostId: a, title: "Họp", startsAt: t1, endsAt: t0 }),
      ),
    ).toBe("23514");
    const [m] = await db
      .insert(s.meetups)
      .values({ spaceId, zoneId, hostId: a, title: "Họp", startsAt: t0, endsAt: t1 })
      .returning();
    await db.insert(s.meetupRsvps).values({ meetupId: m!.id, userId: a, answer: "yes" });
    expect(await pgCode(db.insert(s.meetupRsvps).values({ meetupId: m!.id, userId: a, answer: "no" }))).toBe(
      "23505",
    );
  });

  test("moderation: one report per reporter and target; resolved needs resolved_at; ban keyed by (space, user)", async () => {
    const a = await makeUser("rep");
    const b = await makeUser("bad");
    const { spaceId } = await makeSpace(a);
    const report = {
      reporterId: a,
      targetKind: "user" as const,
      targetId: b,
      spaceId,
      reason: "spam" as const,
    };
    await db.insert(s.reports).values(report);
    expect(await pgCode(db.insert(s.reports).values(report))).toBe("23505");
    expect(
      await pgCode(db.insert(s.reports).values({ ...report, targetKind: "post", state: "resolved" })),
    ).toBe("23514");
    await db.insert(s.spaceBans).values({ spaceId, userId: b, bannedBy: a });
    expect(await pgCode(db.insert(s.spaceBans).values({ spaceId, userId: b }))).toBe("23505");
  });

  test("one open focus session and one open zone visit per user", async () => {
    const a = await makeUser("fs");
    const { spaceId, zoneId } = await makeSpace(a);
    await db.insert(s.focusSessions).values({ userId: a, spaceId });
    expect(await pgCode(db.insert(s.focusSessions).values({ userId: a, spaceId }))).toBe("23505");
    await db.insert(s.zoneVisits).values({ spaceId, zoneId, userId: a });
    expect(await pgCode(db.insert(s.zoneVisits).values({ spaceId, zoneId, userId: a }))).toBe("23505");
  });
});

describe("purchase (space fund)", () => {
  test("same idempotency key twice charges once", async () => {
    const a = await makeUser("buy");
    const { spaceId } = await makeSpace(a);
    await adjustWallet(db, { spaceId }, "xu", 400, `seed:${spaceId}`);
    const input = {
      spaceId,
      itemKey: "shelf",
      buyerId: a,
      idempotencyKey: uid(),
      placement: { tx: 3, ty: 4 },
    };
    const first = await purchaseSpaceItem(db, input);
    const second = await purchaseSpaceItem(db, input);
    expect(first.replayed).toBe(false);
    expect(second).toEqual({ ...first, replayed: true });
    expect(first.balance).toBe(250);
    const items = await db.select().from(s.spaceItems).where(eq(s.spaceItems.spaceId, spaceId));
    expect(items.length).toBe(1);
  });

  test("no placement: item goes to storage; stored rows need no tile", async () => {
    const a = await makeUser("buy");
    const { spaceId } = await makeSpace(a);
    await adjustWallet(db, { spaceId }, "xu", 400, `seed:${spaceId}`);
    const r = await purchaseSpaceItem(db, { spaceId, itemKey: "shelf", buyerId: a, idempotencyKey: uid() });
    const [row] = await db.select().from(s.spaceItems).where(eq(s.spaceItems.id, r.spaceItemId));
    expect(row?.storedAt).not.toBeNull();
    expect(row?.tx).toBeNull();
    // placed without a tile, or stored with a tile: both rejected
    const bad = { spaceId, itemKey: "shelf", placedBy: a };
    expect(await pgCode(db.insert(s.spaceItems).values({ ...bad, tx: 1 }))).toBe("23514");
    expect(await pgCode(db.insert(s.spaceItems).values({ ...bad, tx: 1, ty: 1, storedAt: new Date() }))).toBe(
      "23514",
    );
  });

  test("concurrent requests with the same key: one charge", async () => {
    const a = await makeUser("buy");
    const { spaceId } = await makeSpace(a);
    await adjustWallet(db, { spaceId }, "xu", 1000, `seed:${spaceId}`);
    const input = {
      spaceId,
      itemKey: "shelf",
      buyerId: a,
      idempotencyKey: uid(),
      placement: { tx: 1, ty: 1 },
    };
    const results = await Promise.all(Array.from({ length: 5 }, () => purchaseSpaceItem(db, input)));
    expect(results.filter((r) => !r.replayed).length).toBe(1);
    const [w] = await db.select().from(s.wallets).where(eq(s.wallets.spaceId, spaceId));
    expect(w!.balance).toBe(850);
  });

  test("concurrent different purchases never overdraw", async () => {
    const a = await makeUser("buy");
    const { spaceId } = await makeSpace(a);
    await adjustWallet(db, { spaceId }, "xu", 400, `seed:${spaceId}`);
    // projector 300 each, fund 400: exactly one succeeds
    const settled = await Promise.allSettled(
      [0, 1].map((i) =>
        purchaseSpaceItem(db, {
          spaceId,
          itemKey: "projector",
          buyerId: a,
          idempotencyKey: uid(),
          placement: { tx: i, ty: 0 },
        }),
      ),
    );
    expect(settled.filter((r) => r.status === "fulfilled").length).toBe(1);
    const rejected = settled.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(InsufficientFundsError);
    const [w] = await db.select().from(s.wallets).where(eq(s.wallets.spaceId, spaceId));
    expect(w!.balance).toBe(100);
    expect((await findUnbalancedWallets(db)).length).toBe(0);
  });
});

describe("rewards", () => {
  test("80/20 split to user and fund, plus xp; idempotent", async () => {
    const a = await makeUser("rw");
    const { spaceId } = await makeSpace(a);
    const r = {
      userId: a,
      spaceId,
      reason: "gathering" as const,
      xu: 15,
      xp: 15,
      idempotencyKey: `gathering:${uid()}:${a}`,
    };
    const [first, again] = await Promise.all([grantReward(db, r), grantReward(db, r)]);
    expect([first.replayed, again.replayed].sort()).toEqual([false, true]);
    expect(first.userXu + first.fundXu).toBe(15);
    expect(first.fundXu).toBe(3);
    const ws = await db.select().from(s.wallets).where(sql`user_id = ${a} OR space_id = ${spaceId}`);
    const bal = Object.fromEntries(ws.map((w) => [`${w.ownerKind}:${w.currency}`, w.balance]));
    expect(bal).toEqual({ "user:xu": 12, "user:xp": 15, "space:xu": 3 });
    expect((await findUnbalancedWallets(db)).length).toBe(0);
  });
});

describe("feed", () => {
  test("cursor pagination over followed users and spaces", async () => {
    const me = await makeUser("feed");
    const friend = await makeUser("feed");
    const stranger = await makeUser("feed");
    const { spaceId } = await makeSpace(stranger);
    await db.update(s.spaces).set({ visibility: "public" }).where(eq(s.spaces.id, spaceId));
    await db.insert(s.follows).values({ followerId: me, targetKind: "user", targetUserId: friend });
    await db.insert(s.follows).values({ followerId: me, targetKind: "space", targetSpaceId: spaceId });
    const base = Date.parse("2026-10-01T00:00:00Z");
    const mine: string[] = [];
    for (let i = 0; i < 25; i++) {
      const author = [me, friend, stranger][i % 3]!;
      const inSpace = author === stranger && i % 2 === 0;
      const [p] = await db
        .insert(s.posts)
        .values({
          authorId: author,
          spaceId: inSpace ? spaceId : null,
          audience: inSpace ? "public" : "followers",
          body: `#${i}`,
          createdAt: new Date(base + (i % 5) * 1000),
        })
        .returning();
      if (author !== stranger || inSpace) mine.push(p!.id);
    }
    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await feedPage(db, me, { cursor, limit: 4 });
      seen.push(...page.posts.map((p) => p.id));
      cursor = page.nextCursor;
    } while (cursor);
    expect(seen.length).toBe(mine.length);
    expect(new Set(seen).size).toBe(seen.length);
    expect(new Set(seen)).toEqual(new Set(mine));
  });

  test("audience: what happens in a space stays in the space", async () => {
    const me = await makeUser("aud");
    const owner = await makeUser("aud");
    const friend = await makeUser("aud");
    const { spaceId } = await makeSpace(owner);
    // me follows the space and both people; friend follows me back, owner does not
    await db.insert(s.follows).values([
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
      const [p] = await db
        .insert(s.posts)
        .values({ authorId, audience, spaceId: inSpace ? spaceId : null, body: audience })
        .returning();
      return p!.id;
    };
    const membersOnly = await post(owner, "members", true);
    const publicInPrivate = await post(owner, "public", true);
    const ownerFollowers = await post(owner, "followers");
    const ownerFriends = await post(owner, "friends");
    const friendFriends = await post(friend, "friends");
    const ids = async () => new Set((await feedPage(db, me, { limit: 50 })).posts.map((p) => p.id));

    // not a member, space private: nothing from inside the space
    let seen = await ids();
    expect(seen.has(membersOnly)).toBe(false);
    expect(seen.has(publicInPrivate)).toBe(false);
    expect(seen.has(ownerFollowers)).toBe(true);
    expect(seen.has(ownerFriends)).toBe(false); // owner does not follow me back
    expect(seen.has(friendFriends)).toBe(true);

    // space turns public: only the post its author made public leaks out
    await db.update(s.spaces).set({ visibility: "public" }).where(eq(s.spaces.id, spaceId));
    seen = await ids();
    expect(seen.has(publicInPrivate)).toBe(true);
    expect(seen.has(membersOnly)).toBe(false);

    // joining the space shows members-only posts, even without following the space
    await db
      .delete(s.follows)
      .where(sql`${s.follows.followerId} = ${me} AND ${s.follows.targetSpaceId} = ${spaceId}`);
    await db.insert(s.spaceMembers).values({ spaceId, userId: me, role: "member" });
    expect((await ids()).has(membersOnly)).toBe(true);

    // shape: a space post cannot be 'followers', a personal post cannot be 'members'
    expect(
      await pgCode(db.insert(s.posts).values({ authorId: me, spaceId, audience: "followers", body: "x" })),
    ).toBe("23514");
    expect(await pgCode(db.insert(s.posts).values({ authorId: me, audience: "members", body: "x" }))).toBe(
      "23514",
    );
  });
});

describe("items seed", () => {
  test("catalog seeded from packages/core; re-seed is idempotent; missing keys retire", async () => {
    const rows = await loadCatalogRows();
    expect(rows.length).toBeGreaterThan(5);
    const again = await seedItems(db, rows);
    expect(again.retired).toBe(0);
    const [shelf] = await db.select().from(s.items).where(eq(s.items.itemKey, "shelf"));
    expect(shelf?.function).toBe("shelf");
    expect(shelf?.maxLevel).toBe(3);
    // temporary wearable sample until packages/core/src/catalog/wearables.ts exists
    const hat = wearableToRow({
      itemKey: "acc_test_hat",
      kind: "wearable",
      name: "Mũ thử",
      price: 40,
      layer: "accessory",
    });
    await seedItems(db, [...rows, hat]);
    const res = await seedItems(db, rows);
    expect(res.retired).toBe(1);
    const [h] = await db.select().from(s.items).where(eq(s.items.itemKey, "acc_test_hat"));
    expect(h?.retiredAt).not.toBeNull();
    expect(furnitureToRow).toBeDefined();
  });
});

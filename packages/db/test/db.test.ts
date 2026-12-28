/**
 * Real Postgres tests. Owns the database `xom_contract_test` (recreated each run and dropped when the suite ends).
 * TEST_DATABASE_ADMIN_URL (default postgres://localhost:5432/postgres) must be able to CREATE DATABASE.
 * TEST_DB_NAME (default xom_contract_test): use a different name per worktree when tests run in parallel.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { FURNITURE_ITEMS } from "@xom/core/catalog/items";
import { templateBuiltinItems, templateMap } from "@xom/core/sim";
import { SQL } from "bun";
import { and, eq, sql } from "drizzle-orm";
import { createDb, type Db } from "#src/client.ts";
import { runMigrations } from "#src/migrate.ts";
import * as s from "#src/schema/index.ts";
import { furnitureToRow, loadCatalogRows, seedItems, wearableToRow } from "#src/seed/items.ts";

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

async function testUpgrade(
  targetFile: string,
  check: (up: SQL, applyTarget: () => Promise<void>) => Promise<void>,
) {
  const upName = `${DB_NAME}_upgrade`;
  const upUrl = ADMIN_URL.replace(/\/[^/]*$/, `/${upName}`);
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${upName} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${upName}`);
  await admin.close();
  const up = new SQL(upUrl, { max: 1 });
  try {
    const dir = `${import.meta.dir}/../drizzle`;
    const journal: { entries: { tag: string }[] } = await Bun.file(`${dir}/meta/_journal.json`).json();
    const files = journal.entries.map(({ tag }) => `${tag}.sql`);
    const apply = async (file: string) => {
      const text = await Bun.file(`${dir}/${file}`).text();
      await up.begin(async (tx) => {
        for (const statement of text.split("--> statement-breakpoint")) {
          if (statement.trim()) await tx.unsafe(statement);
        }
      });
    };
    const target = files.indexOf(targetFile);
    expect(target).toBeGreaterThan(0);
    for (const file of files.slice(0, target)) await apply(file);
    await check(up, () => apply(targetFile));
  } finally {
    await up.close();
    const cleanup = new SQL(ADMIN_URL, { max: 1 });
    try {
      await cleanup.unsafe(`DROP DATABASE IF EXISTS ${upName} WITH (FORCE)`);
    } finally {
      await cleanup.close();
    }
  }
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
  const admin = new SQL(ADMIN_URL, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB_NAME} WITH (FORCE)`);
  await admin.close();
});

describe("join request constraints (spec/02 §2.3, #124)", () => {
  test("one pending per pair under concurrent inserts, with terminal history retained", async () => {
    const owner = await makeUser("joinowner");
    const userId = await makeUser("applicant");
    const { spaceId } = await makeSpace(owner);
    const attempts = await Promise.allSettled(
      Array.from({ length: 3 }, () => db.insert(s.joinRequests).values({ spaceId, userId }).returning()),
    );
    expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const [pending] = await db.select().from(s.joinRequests).where(eq(s.joinRequests.spaceId, spaceId));
    expect(pending).toMatchObject({ state: "pending", resolvedAt: null, resolvedBy: null });
    await db
      .update(s.joinRequests)
      .set({ state: "rejected", resolvedAt: new Date(), resolvedBy: owner })
      .where(eq(s.joinRequests.id, pending!.id));
    await db.insert(s.joinRequests).values({ spaceId, userId });
    expect(await db.select().from(s.joinRequests).where(eq(s.joinRequests.spaceId, spaceId))).toHaveLength(2);
  });

  test("pending has no resolution; final states need resolvedAt; foreign keys and enum are enforced", async () => {
    const owner = await makeUser("joinowner");
    const userId = await makeUser("applicant");
    const { spaceId } = await makeSpace(owner);
    expect(await pgCode(db.insert(s.joinRequests).values({ spaceId, userId, resolvedAt: new Date() }))).toBe(
      "23514",
    );
    expect(await pgCode(db.insert(s.joinRequests).values({ spaceId, userId, resolvedBy: owner }))).toBe(
      "23514",
    );
    for (const state of ["approved", "rejected", "cancelled"] as const) {
      expect(await pgCode(db.insert(s.joinRequests).values({ spaceId, userId, state }))).toBe("23514");
      await db.insert(s.joinRequests).values({ spaceId, userId, state, resolvedAt: new Date() });
    }
    expect(await pgCode(db.insert(s.joinRequests).values({ spaceId, userId: uid() }))).toBe("23503");
    expect(await pgCode(db.insert(s.joinRequests).values({ spaceId: uid(), userId }))).toBe("23503");
    expect(
      await pgCode(
        raw`INSERT INTO join_requests (space_id, user_id, state) VALUES (${spaceId}, ${userId}, 'expired')`,
      ),
    ).toBe("22P02");
  });

  test("deleting resolver preserves history with null actor; deleting applicant cascades", async () => {
    const owner = await makeUser("joinowner");
    const userId = await makeUser("applicant");
    const resolver = await makeUser("resolver");
    const { spaceId } = await makeSpace(owner);
    const [request] = await db
      .insert(s.joinRequests)
      .values({ spaceId, userId, state: "approved", resolvedAt: new Date(), resolvedBy: resolver })
      .returning();
    await db.delete(s.users).where(eq(s.users.id, resolver));
    const [history] = await db.select().from(s.joinRequests).where(eq(s.joinRequests.id, request!.id));
    expect(history?.resolvedBy).toBeNull();
    expect(history?.state).toBe("approved");
    await db.delete(s.users).where(eq(s.users.id, userId));
    expect(await db.select().from(s.joinRequests).where(eq(s.joinRequests.id, request!.id))).toHaveLength(0);
  });
});

describe("migrations", () => {
  test("space settings contract preserves legacy inserts and stores policy/timezone independently", async () => {
    const owner = await makeUser("settingsowner");
    const { spaceId } = await makeSpace(owner);
    const [legacy] = await db.select().from(s.spaces).where(eq(s.spaces.id, spaceId));
    expect(legacy?.joinPolicy).toBe("open");
    expect(legacy?.timezone).toBeNull();
    expect(legacy?.timezoneChangedAt).toBeNull();
    expect(legacy?.pendingTimezone).toBeNull();
    expect(legacy?.timezoneEffectiveAt).toBeNull();
    expect(
      await pgCode(raw`UPDATE spaces SET pending_timezone = 'Europe/Berlin' WHERE id = ${spaceId}`),
    ).toBe("23514");
    expect(await pgCode(raw`UPDATE spaces SET timezone_effective_at = now() WHERE id = ${spaceId}`)).toBe(
      "23514",
    );
    await db
      .update(s.spaces)
      .set({ pendingTimezone: "Europe/Berlin", timezoneEffectiveAt: new Date("2026-10-24T00:00:00Z") })
      .where(eq(s.spaces.id, spaceId));
    const [pending] = await db.select().from(s.spaces).where(eq(s.spaces.id, spaceId));
    expect(pending?.pendingTimezone).toBe("Europe/Berlin");
    expect(pending?.timezoneEffectiveAt?.toISOString()).toBe("2026-10-24T00:00:00.000Z");
    const changedAt = new Date("2026-10-23T12:00:00Z");
    await db
      .update(s.spaces)
      .set({ joinPolicy: "approval", timezone: "America/New_York", timezoneChangedAt: changedAt })
      .where(eq(s.spaces.id, spaceId));
    const [updated] = await db.select().from(s.spaces).where(eq(s.spaces.id, spaceId));
    expect(updated?.joinPolicy).toBe("approval");
    expect(updated?.timezone).toBe("America/New_York");
    expect(updated?.timezoneChangedAt?.toISOString()).toBe(changedAt.toISOString());
    expect(await pgCode(raw`UPDATE spaces SET join_policy = 'private' WHERE id = ${spaceId}`)).toBe("22P02");
  });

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
      "idempotency_keys",
      "follows",
      "posts",
      "comments",
      "reactions",
      "notifications",
      "spaces",
      "space_members",
      "join_requests",
      "space_invites",
      "space_areas",
      "zones",
      "zone_access",
      "items",
      "space_items",
      "user_items",
      "wallets",
      "radio_discs",
      "radio_disc_unlocks",
      "radio_tracks",
      "ledger_entries",
      "wallet_changes",
      "item_purchase_publications",
      "reward_examinations",
      "votes",
      "vote_ballots",
      "focus_sessions",
      "table_tennis_results",
      "zone_visits",
      "gathering_checks",
      "gatherings",
      "gathering_members",
      "thanks",
      "streaks",
      "quests",
      "quest_progress",
      "quest_participants",
      "trees",
      "guestbook_entries",
      "meetups",
      "meetup_rsvps",
      "meetup_attendance",
      "calendar_feeds",
      "collab_docs",
      "whiteboard_libraries",
      "board_pages",
      "collab_reward_updates",
      "files",
      "file_opens",
      "recordings",
      "chat_messages",
      "chat_images",
      "chat_message_files",
      "chat_message_images",
      "reports",
      "space_bans",
      "push_subscriptions",
      "npc_turns",
      "npc_events",
      "npc_memories",
    ];
    for (const t of expected) expect(names).toContain(t);
    expect(names.length).toBe(expected.length);
  });

  test("quests and streaks: pair is gone; quest_participants keyed by (quest, user) and cascades from the quest", async () => {
    const cols = await raw`SELECT column_name FROM information_schema.columns WHERE table_name = 'streaks'`;
    const names = cols.map((r: { column_name: string }) => r.column_name);
    expect(names).not.toContain("kind");
    expect(names).not.toContain("partner_id");
    const qcols = await raw`SELECT column_name FROM information_schema.columns WHERE table_name = 'quests'`;
    expect(qcols.map((r: { column_name: string }) => r.column_name)).not.toContain("partner_id");
    const enums = await raw`SELECT typname FROM pg_type WHERE typname = 'streak_kind'`;
    expect(enums.length).toBe(0);

    const a = await makeUser("qp");
    const b = await makeUser("qp");
    const { spaceId } = await makeSpace(a);
    const base = { questKey: "weekly_focus", kind: "weekly" as const, startsAt: new Date(), goal: {} };
    // 'pair' is no longer a quest scope or kind (invalid enum input: 22P02)
    expect(
      await pgCode(raw`INSERT INTO quests (quest_key, scope, kind, user_id, starts_at, goal)
        VALUES ('x_pair', 'pair', 'weekly', ${a}, now(), '{}')`),
    ).toBe("22P02");
    expect(
      await pgCode(raw`INSERT INTO quests (quest_key, scope, kind, user_id, starts_at, goal)
        VALUES ('x_pair', 'user', 'pair', ${a}, now(), '{}')`),
    ).toBe("22P02");
    // a streak is one row per user
    await db.insert(s.streaks).values({ userId: a });
    expect(await pgCode(db.insert(s.streaks).values({ userId: a }))).toBe("23505");

    const [q] = await db
      .insert(s.quests)
      .values({ ...base, scope: "space", spaceId })
      .returning();
    const questId = q!.id;
    const at = new Date();
    await db.insert(s.questParticipants).values({ questId, userId: a, firstContributedAt: at });
    await db.insert(s.questParticipants).values({ questId, userId: b, firstContributedAt: at });
    expect(
      await pgCode(db.insert(s.questParticipants).values({ questId, userId: a, firstContributedAt: at })),
    ).toBe("23505");
    await db.delete(s.quests).where(eq(s.quests.id, questId));
    const left = await db.select().from(s.questParticipants).where(eq(s.questParticipants.questId, questId));
    expect(left.length).toBe(0);
  });

  test("upgrade 0011 -> 0012: pair rows are removed, solo rows survive", async () => {
    await testUpgrade("0012_drop_pair_add_quest_participants.sql", async (up, applyTarget) => {
      await up`INSERT INTO users (id, handle, email, display_name) VALUES
        ('00000000-0000-7000-8000-000000000001', 'up_one', 'u1@ex.vn', 'U1'),
        ('00000000-0000-7000-8000-000000000002', 'up_two', 'u2@ex.vn', 'U2')`;
      await up`INSERT INTO streaks (kind, user_id, partner_id, current, best) VALUES
        ('solo', '00000000-0000-7000-8000-000000000001', NULL, 3, 5),
        ('pair', '00000000-0000-7000-8000-000000000001', '00000000-0000-7000-8000-000000000002', 2, 2)`;
      await up`INSERT INTO quests (quest_key, scope, kind, user_id, partner_id, starts_at, goal) VALUES
        ('q_solo', 'user', 'weekly', '00000000-0000-7000-8000-000000000001', NULL, now(), '{}'),
        ('q_pair', 'pair', 'pair', '00000000-0000-7000-8000-000000000001', '00000000-0000-7000-8000-000000000002', now(), '{}')`;
      await up`INSERT INTO quest_progress (quest_id, metric, value) SELECT id, 'focus_minutes', 4 FROM quests`;

      await applyTarget();

      const st = await up`SELECT current, best FROM streaks`;
      expect(st.map((r: { current: number; best: number }) => [r.current, r.best])).toEqual([[3, 5]]);
      const qs = await up`SELECT quest_key, scope::text AS scope, kind::text AS kind FROM quests`;
      expect(qs).toEqual([{ quest_key: "q_solo", scope: "user", kind: "weekly" }]);
      const pr = await up`SELECT count(*)::int AS n FROM quest_progress`;
      expect(pr[0].n).toBe(1);
    });
  });

  test("upgrade 0029 -> 0030: backfills qualifying fund contributions for each wallet", async () => {
    await testUpgrade("0030_phase_b_fund.sql", async (up, applyTarget) => {
      const ownerId = uid();
      const spaceId = uid();
      const otherSpaceId = uid();
      const userWalletId = uid();
      const fundWalletId = uid();
      const otherFundWalletId = uid();
      await up`INSERT INTO users (id, handle, email, display_name)
        VALUES (${ownerId}, 'fund_upgrade', 'fund-upgrade@ex.vn', 'Fund Upgrade')`;
      await up.begin(async (tx) => {
        await tx`INSERT INTO spaces (id, name, template_key, created_by) VALUES
          (${spaceId}, 'Fund Upgrade', 'team_office', ${ownerId}),
          (${otherSpaceId}, 'Other Fund', 'team_office', ${ownerId})`;
        await tx`INSERT INTO space_members (space_id, user_id, role) VALUES
          (${spaceId}, ${ownerId}, 'owner'), (${otherSpaceId}, ${ownerId}, 'owner')`;
      });
      await up`INSERT INTO wallets (id, owner_kind, user_id, space_id, currency, balance, lifetime_earned) VALUES
        (${userWalletId}, 'user', ${ownerId}, NULL, 'coin', 1700, 2000),
        (${fundWalletId}, 'space', NULL, ${spaceId}, 'coin', 1620, 1700),
        (${otherFundWalletId}, 'space', NULL, ${otherSpaceId}, 'coin', 50, 50)`;
      await up`INSERT INTO ledger_entries (wallet_id, delta, balance_after, reason, idempotency_key) VALUES
        (${userWalletId}, 2000, 2000, 'adjustment', 'upgrade-user-adjustment'),
        (${userWalletId}, -300, 1700, 'fund_contribution', 'upgrade-user-contribution'),
        (${fundWalletId}, 1300, 1300, 'fund_share', 'upgrade-fund-share'),
        (${fundWalletId}, 300, 1600, 'fund_contribution', 'upgrade-fund-contribution'),
        (${fundWalletId}, -80, 1520, 'purchase', 'upgrade-fund-purchase'),
        (${fundWalletId}, 30, 1550, 'refund', 'upgrade-fund-refund'),
        (${fundWalletId}, 70, 1620, 'adjustment', 'upgrade-fund-adjustment'),
        (${otherFundWalletId}, 50, 50, 'adjustment', 'upgrade-other-fund-adjustment')`;

      await applyTarget();

      const result = await up`SELECT id, balance::int AS balance, lifetime_earned::int AS "lifetimeEarned"
        FROM wallets WHERE id IN (${userWalletId}, ${fundWalletId}, ${otherFundWalletId})`;
      expect(result).toHaveLength(3);
      expect(result).toEqual(
        expect.arrayContaining([
          { id: userWalletId, balance: 1700, lifetimeEarned: 2000 },
          { id: fundWalletId, balance: 1620, lifetimeEarned: 1600 },
          { id: otherFundWalletId, balance: 50, lifetimeEarned: 0 },
        ]),
      );
    });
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
      .set({
        look: {
          body: { itemKey: "body_01" },
          outfit: { itemKey: "outfit_01", variant: "01" },
          hair: { itemKey: "hair_01", variant: "02" },
        },
      })
      .where(eq(s.users.id, u));
    const [r] =
      await raw`SELECT jsonb_typeof(look) AS t, look#>>'{hair,itemKey}' AS hair FROM users WHERE id = ${u}`;
    expect(r).toEqual({ t: "object", hair: "hair_01" });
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
      .values({ ownerKind: "user", userId: u, currency: "coin" })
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

  test("post audience shape: a space post cannot be 'followers', a personal post cannot be 'members'", async () => {
    const u = await makeUser("post");
    const { spaceId } = await makeSpace(u);
    expect(
      await pgCode(db.insert(s.posts).values({ authorId: u, spaceId, audience: "followers", body: "x" })),
    ).toBe("23514");
    expect(await pgCode(db.insert(s.posts).values({ authorId: u, audience: "members", body: "x" }))).toBe(
      "23514",
    );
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

  test("recordings: one live recording per recorder, zone and recorder in the same space, ready needs its size and length", async () => {
    const u = await makeUser("rec");
    const one = await makeSpace(u);
    const two = await makeSpace(u);
    const [recorder] = await db
      .insert(s.spaceItems)
      .values({ spaceId: one.spaceId, itemKey: "recorder", zoneId: one.zoneId, tx: 2, ty: 2 })
      .returning();
    const [otherRecorder] = await db
      .insert(s.spaceItems)
      .values({ spaceId: two.spaceId, itemKey: "recorder", zoneId: two.zoneId, tx: 2, ty: 2 })
      .returning();
    if (!recorder) throw new Error("recorder not inserted");
    if (!otherRecorder) throw new Error("recorder in the other space not inserted");
    const base = { spaceId: one.spaceId, zoneId: one.zoneId, spaceItemId: recorder.id, startedBy: u };
    const key = () => `spaces/${one.spaceId}/recordings/${uid()}.mp4`;
    await db.insert(s.recordings).values({ ...base, objectKey: key() });
    expect(await pgCode(db.insert(s.recordings).values({ ...base, objectKey: key() }))).toBe("23505");
    expect(
      await pgCode(
        db.insert(s.recordings).values({ ...base, spaceItemId: otherRecorder.id, objectKey: key() }),
      ),
    ).toBe("23503");
    await db.update(s.recordings).set({ status: "cancelled", endReason: "declined" });
    const now = new Date();
    const [limited] = await db
      .insert(s.recordings)
      .values({
        ...base,
        objectKey: key(),
        status: "ready",
        startedAt: new Date(now.getTime() - 60_000),
        endedAt: now,
        endReason: "limit_reached",
        durationMs: 60_000,
        sizeBytes: 1_000_000,
      })
      .returning();
    expect(limited?.endReason).toBe("limit_reached");
    await db.insert(s.recordings).values({ ...base, objectKey: key(), status: "recording", startedAt: now });
    expect(
      await pgCode(db.insert(s.recordings).values({ ...base, objectKey: key(), status: "recording" })),
    ).toBe("23514");
    expect(
      await pgCode(
        db
          .insert(s.recordings)
          .values({ ...base, objectKey: key(), status: "ready", startedAt: now, endedAt: now }),
      ),
    ).toBe("23514");
    expect(
      await pgCode(
        db
          .insert(s.recordings)
          .values({ ...base, zoneId: two.zoneId, objectKey: key(), status: "cancelled" }),
      ),
    ).toBe("23503");
    expect(
      await pgCode(
        db
          .insert(s.recordings)
          .values({ ...base, objectKey: key(), status: "failed", durationMs: 7_200_000 }),
      ),
    ).toBe("no error");
    expect(
      await pgCode(
        db
          .insert(s.recordings)
          .values({ ...base, objectKey: key(), status: "failed", durationMs: 7_200_001 }),
      ),
    ).toBe("23514");
  });

  test("radio_tracks: one active track per playlist position, checked at commit so tracks can swap", async () => {
    const u = await makeUser("radio");
    const { spaceId } = await makeSpace(u);
    const track = (position: number | null, durationMs: number | null = 60_000) => ({
      spaceId,
      title: "Bài nhạc",
      objectKey: `spaces/${spaceId}/radio/${uid()}.mp3`,
      mimeType: "audio/mpeg" as const,
      sizeBytes: 1_000,
      durationMs,
      position,
      uploadedBy: u,
    });
    const [first] = await db.insert(s.radioTracks).values(track(1)).returning();
    const [second] = await db.insert(s.radioTracks).values(track(2)).returning();
    if (!first || !second) throw new Error("radio tracks not inserted");
    expect(await pgCode(db.insert(s.radioTracks).values(track(1)))).toBe("23505");
    expect(await pgCode(db.insert(s.radioTracks).values(track(0)))).toBe("23514");
    expect(await pgCode(db.insert(s.radioTracks).values({ ...track(22), objectKey: null }))).toBe("23514");
    expect(await pgCode(db.insert(s.radioTracks).values(track(3, null)))).toBe("23514");
    expect(await pgCode(db.insert(s.radioTracks).values(track(null)))).toBe("23514");
    expect(await pgCode(db.insert(s.radioTracks).values(track(null, null)))).toBe("no error");

    await db.transaction(async (tx) => {
      await tx.update(s.radioTracks).set({ position: 2 }).where(eq(s.radioTracks.id, first.id));
      await tx.update(s.radioTracks).set({ position: 1 }).where(eq(s.radioTracks.id, second.id));
    });
    const order = await db
      .select({ id: s.radioTracks.id, position: s.radioTracks.position })
      .from(s.radioTracks)
      .where(sql`${s.radioTracks.spaceId} = ${spaceId} AND ${s.radioTracks.position} IS NOT NULL`)
      .orderBy(s.radioTracks.position);
    expect(order.map((row) => row.id)).toEqual([second.id, first.id]);
    expect(
      await pgCode(
        db.transaction(async (tx) => {
          await tx.update(s.radioTracks).set({ position: 1 }).where(eq(s.radioTracks.id, first.id));
        }),
      ),
    ).toBe("23505");

    expect(
      await pgCode(
        db.update(s.radioTracks).set({ deletedAt: new Date() }).where(eq(s.radioTracks.id, first.id)),
      ),
    ).toBe("23514");
    await db
      .update(s.radioTracks)
      .set({ deletedAt: new Date(), position: null })
      .where(eq(s.radioTracks.id, first.id));
    expect(await pgCode(db.insert(s.radioTracks).values(track(2)))).toBe("no error");
    expect(await pgCode(db.insert(s.radioTracks).values(track(21)))).toBe("no error");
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

  test("idempotency_keys: composite PK (user_id, key) and key length check", async () => {
    const u = await makeUser("idem_user");
    await db.insert(s.idempotencyKeys).values({
      userId: u,
      key: "idem-key-12345",
      operationId: "createSpace",
      bodyHash: "hash-123",
    });
    // Duplicate PK (same user, same key) -> 23505
    expect(
      await pgCode(
        db.insert(s.idempotencyKeys).values({
          userId: u,
          key: "idem-key-12345",
          operationId: "createSpace",
          bodyHash: "hash-456",
        }),
      ),
    ).toBe("23505");
    // Short key (< 8 chars) -> 23514
    expect(
      await pgCode(
        db.insert(s.idempotencyKeys).values({
          userId: u,
          key: "short",
          operationId: "createSpace",
          bodyHash: "hash-789",
        }),
      ),
    ).toBe("23514");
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
      itemKey: "outfit_test_hat",
      kind: "wearable",
      name: "Mũ thử",
      price: 40,
      layer: "outfit",
    });
    await seedItems(db, [...rows, hat]);
    const res = await seedItems(db, rows);
    expect(res.retired).toBe(1);
    const [h] = await db.select().from(s.items).where(eq(s.items.itemKey, "outfit_test_hat"));
    expect(h?.retiredAt).not.toBeNull();
    expect(furnitureToRow).toBeDefined();
  });
});

describe("migration 0013: backfill team_office zones", () => {
  // No single-migration runner exists (runMigrations applies the whole folder), so the SQL file is run directly.
  const sqlText = Bun.file(`${import.meta.dir}/../drizzle/0013_backfill_team_office_zones.sql`);
  const runBackfill = async () => raw.unsafe(await sqlText.text());
  const zonesOf = async (spaceId: string) => db.select().from(s.zones).where(eq(s.zones.spaceId, spaceId));

  test("adds missing map zones once, leaves other rows and templates alone, and is idempotent", async () => {
    const owner = await makeUser("backfill");
    const mapZones = templateMap("team_office").zones;
    expect(mapZones).toHaveLength(6);

    // pre-migration shape: old test-map keys only
    const old = await makeSpace(owner); // team_office with meeting-a
    await db.insert(s.zones).values({ spaceId: old.spaceId, zoneKey: "library", name: "Thư viện" });
    const bare = async (name: string, templateKey: string) => {
      const id = uid();
      await db.transaction(async (tx) => {
        await tx.insert(s.spaces).values({ id, name, templateKey, createdBy: owner });
        await tx.insert(s.spaceMembers).values({ spaceId: id, userId: owner, role: "owner" });
      });
      return id;
    };
    const empty = await bare("Xóm trống", "team_office"); // team_office without any zone
    const other = await bare("Xóm khác", "classroom"); // other template must stay untouched

    await runBackfill();
    const snapshot = async () => ({
      old: (await zonesOf(old.spaceId)).map((z) => z.id).sort(),
      empty: (await zonesOf(empty)).map((z) => z.id).sort(),
    });
    const afterFirst = await snapshot();

    for (const id of [old.spaceId, empty]) {
      const rows = await zonesOf(id);
      for (const mz of mapZones) {
        const matches = rows.filter((r) => r.zoneKey === mz.mapKey);
        expect(matches).toHaveLength(1);
        expect(matches[0]).toMatchObject({ name: mz.name, privacy: mz.privacy, mode: mz.mode });
      }
    }
    // existing rows kept: meeting-a keeps its id, orphan library stays
    const oldRows = await zonesOf(old.spaceId);
    expect(oldRows.find((r) => r.zoneKey === "meeting-a")?.id).toBe(old.zoneId);
    expect(oldRows.map((r) => r.zoneKey).sort()).toEqual(
      [...mapZones.map((z) => z.mapKey), "library"].sort(),
    );
    expect(await zonesOf(empty)).toHaveLength(6);
    expect(await zonesOf(other)).toHaveLength(0);

    await runBackfill();
    expect(await snapshot()).toEqual(afterFirst);
    expect(await zonesOf(other)).toHaveLength(0);
  });
});

describe("migration 0018: backfill built-in space items of team_office", () => {
  const sqlText = Bun.file(`${import.meta.dir}/../drizzle/0018_backfill_builtin_space_items.sql`);
  const runBackfill = async () => raw.unsafe(await sqlText.text());
  const itemsOf = async (spaceId: string) =>
    db.select().from(s.spaceItems).where(eq(s.spaceItems.spaceId, spaceId));

  test("its catalog rows are the seed rows of the builtin items", async () => {
    const text = await sqlText.text();
    for (const key of ["cabinet", "calendar", "whiteboard"]) {
      const entry = FURNITURE_ITEMS.find((f) => f.itemKey === key);
      if (!entry) throw new Error(key);
      const r = furnitureToRow(entry);
      expect(text).toContain(
        `('${r.itemKey}', '${r.kind}', '${r.function}', '${r.name}', ${r.price ?? "NULL"}, ${r.footprintW}, ${r.footprintH}, ${r.utility}, ${r.scenery}, ${r.minSpaceLevel}, ${r.maxLevel}, '${JSON.stringify(r.data)}'::jsonb)`,
      );
    }
  });

  test("adds the template items once to team_office xóms, keeps existing rows, skips other templates", async () => {
    const owner = await makeUser("builtin");
    const old = await makeSpace(owner);
    const [meetingB] = await db
      .insert(s.zones)
      .values({ spaceId: old.spaceId, zoneKey: "meeting-b", name: "Phòng họp B" })
      .returning();
    const partial = await makeSpace(owner);
    const [kept] = await db
      .insert(s.spaceItems)
      .values({
        spaceId: partial.spaceId,
        itemKey: "cabinet",
        tx: 30,
        ty: 1,
        builtin: true,
        templateObjectKey: "lobby-cabinet",
      })
      .returning();
    const otherId = uid();
    await db.transaction(async (tx) => {
      await tx
        .insert(s.spaces)
        .values({ id: otherId, name: "Xóm khác", templateKey: "club_house", createdBy: owner });
      await tx.insert(s.spaceMembers).values({ spaceId: otherId, userId: owner, role: "owner" });
    });

    await runBackfill();
    const expected = templateBuiltinItems("team_office").filter(
      (item) => !["radio", "recorder", "note_board"].includes(item.itemKey),
    );
    expect(expected).toHaveLength(4);
    const zoneIdOf: Record<string, string | null> = {
      "meeting-a": old.zoneId,
      "meeting-b": meetingB?.id ?? null,
    };
    const view = (await itemsOf(old.spaceId))
      .map((r) => ({
        templateObjectKey: r.templateObjectKey,
        itemKey: r.itemKey,
        tx: r.tx,
        ty: r.ty,
        dir: r.dir,
        zoneId: r.zoneId,
        builtin: r.builtin,
      }))
      .sort((a, b) => String(a.templateObjectKey).localeCompare(String(b.templateObjectKey)));
    expect(view).toEqual(
      expected
        .map((i) => ({
          templateObjectKey: i.templateObjectKey,
          itemKey: i.itemKey,
          tx: i.tx,
          ty: i.ty,
          dir: i.dir,
          zoneId: i.zoneKey === null ? null : (zoneIdOf[i.zoneKey] ?? null),
          builtin: true,
        }))
        .sort((a, b) => a.templateObjectKey.localeCompare(b.templateObjectKey)),
    );
    const partialRows = await itemsOf(partial.spaceId);
    expect(partialRows).toHaveLength(4);
    expect(partialRows.find((r) => r.templateObjectKey === "lobby-cabinet")?.id).toBe(kept?.id);
    expect(partialRows.find((r) => r.templateObjectKey === "meeting-b-whiteboard")?.zoneId).toBeNull();
    expect(await itemsOf(otherId)).toHaveLength(0);

    const ids = async () =>
      [...(await itemsOf(old.spaceId)), ...(await itemsOf(partial.spaceId))].map((r) => r.id).sort();
    const before = await ids();
    await runBackfill();
    expect(await ids()).toEqual(before);
    expect(await itemsOf(otherId)).toHaveLength(0);
  });
});

describe("migration 0035: supply the meeting room B recorder", () => {
  const file = Bun.file(`${import.meta.dir}/../drizzle/0038_backfill_meeting_b_recorder.sql`);
  const runBackfill = async () => raw.unsafe(await file.text());
  const itemsOf = (spaceId: string) =>
    db.select().from(s.spaceItems).where(eq(s.spaceItems.spaceId, spaceId));

  test("refreshes the old catalog and supplies one free device only to eligible spaces", async () => {
    const owner = await makeUser("recorder");
    const roomB = async () => {
      const { spaceId } = await makeSpace(owner);
      const [room] = await db
        .insert(s.zones)
        .values({ spaceId, zoneKey: "meeting-b", name: "Studio" })
        .returning();
      if (!room) throw new Error("missing test room");
      return { spaceId, zoneId: room.id };
    };
    const eligible = await roomB();
    const missing = await makeSpace(owner);
    const deleted = await roomB();
    await db.update(s.spaces).set({ deletedAt: new Date() }).where(eq(s.spaces.id, deleted.spaceId));
    const other = await roomB();
    await db.update(s.spaces).set({ templateKey: "club_house" }).where(eq(s.spaces.id, other.spaceId));
    const existing = await roomB();
    const stale = await roomB();
    await db.insert(s.spaceItems).values([
      { ...existing, itemKey: "recorder", tx: 3, ty: 4 },
      {
        ...stale,
        itemKey: "whiteboard",
        tx: 3,
        ty: 5,
        builtin: true,
        templateObjectKey: "meeting-b-recorder",
      },
    ]);
    const before = await itemsOf(existing.spaceId);
    const preserved = await itemsOf(stale.spaceId);
    await db
      .update(s.items)
      .set({ price: 600, minSpaceLevel: 2, data: { builtin: false }, retiredAt: new Date() })
      .where(eq(s.items.itemKey, "recorder"));
    await runBackfill();
    const entry = FURNITURE_ITEMS.find((f) => f.itemKey === "recorder");
    if (!entry) throw new Error("missing catalog recorder");
    const [catalog] = await db.select().from(s.items).where(eq(s.items.itemKey, "recorder"));
    expect(catalog).toMatchObject({
      ...furnitureToRow(entry),
      price: null,
      data: { limit: { perSpace: 1 } },
    });
    const rows = await itemsOf(eligible.spaceId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      ...eligible,
      itemKey: "recorder",
      tx: 16,
      ty: 5,
      dir: "down",
      builtin: true,
      templateObjectKey: "meeting-b-recorder",
      ledgerEntryId: null,
      storedAt: null,
      placedBy: null,
      level: 1,
    });
    await runBackfill();
    expect(await itemsOf(eligible.spaceId)).toEqual(rows);
    expect(await itemsOf(existing.spaceId)).toEqual(before);
    expect(await itemsOf(stale.spaceId)).toEqual(preserved);
    for (const row of [deleted, other, missing]) expect(await itemsOf(row.spaceId)).toEqual([]);
  });
});

describe("migration 0052: supply the meeting room B note board", () => {
  const file = Bun.file(`${import.meta.dir}/../drizzle/0052_builtin_note_board.sql`);
  const runBackfill = async () => raw.unsafe(await file.text());
  const noteBoardsOf = (spaceId: string) =>
    db
      .select()
      .from(s.spaceItems)
      .where(
        and(eq(s.spaceItems.spaceId, spaceId), eq(s.spaceItems.templateObjectKey, "meeting-b-note-board")),
      );

  test("gives one free board to eligible spaces, beside items already on that wall", async () => {
    const owner = await makeUser("noteboard");
    const roomB = async () => {
      const { spaceId } = await makeSpace(owner);
      const [room] = await db
        .insert(s.zones)
        .values({ spaceId, zoneKey: "meeting-b", name: "Studio" })
        .returning();
      if (!room) throw new Error("missing test room");
      return { spaceId, zoneId: room.id };
    };
    const eligible = await roomB();
    const occupied = await roomB();
    const full = await roomB();
    const missing = await makeSpace(owner);
    const deleted = await roomB();
    await db.update(s.spaces).set({ deletedAt: new Date() }).where(eq(s.spaces.id, deleted.spaceId));
    const other = await roomB();
    await db.update(s.spaces).set({ templateKey: "club_house" }).where(eq(s.spaces.id, other.spaceId));
    await db.insert(s.spaceItems).values({ ...occupied, itemKey: "whiteboard", tx: 23, ty: 4 });
    await db
      .insert(s.spaceItems)
      .values([22, 17, 15].map((tx) => ({ ...full, itemKey: "whiteboard", tx, ty: 4 })));

    await runBackfill();
    const rows = await noteBoardsOf(eligible.spaceId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      ...eligible,
      itemKey: "note_board",
      tx: 22,
      ty: 4,
      dir: "down",
      builtin: true,
      ledgerEntryId: null,
      storedAt: null,
      placedBy: null,
      level: 1,
    });
    expect((await noteBoardsOf(occupied.spaceId)).map(({ tx, ty }) => [tx, ty])).toEqual([[17, 4]]);
    await runBackfill();
    expect(await noteBoardsOf(eligible.spaceId)).toEqual(rows);
    for (const { spaceId } of [full, deleted, other, missing])
      expect(await noteBoardsOf(spaceId)).toEqual([]);
  });
});

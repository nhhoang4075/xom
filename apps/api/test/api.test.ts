/** HTTP smoke test: real Nest app on Bun, real Postgres (database `${TEST_DB_NAME ?? "xom_api_test"}_http`). */

import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { createHash, createHmac } from "node:crypto";
import type { NestExpressApplication } from "@nestjs/platform-express";
import {
  ConsoleMailer,
  DiskObjectStore,
  EddsaTokenSigner,
  FakeCollabGateway,
  FakeHumanCheck,
  FakeIdentityProvider,
  FakeMediaProvider,
  liveKitWebhook,
  MemoryEventBus,
  MemoryPresenceStore,
  MemoryRateLimiter,
  randomIds,
} from "@xom/adapters";
import { dayIndex, dayStart } from "@xom/core/rules";
import { createDb, runMigrations, schema } from "@xom/db";
import {
  type BusEvent,
  ListOnlineFriendsResponse,
  ListUserItemsResponse,
  ListUserSpacesResponse,
} from "@xom/protocol";
import {
  adjustWallet,
  completeIdempotency,
  DEFAULT_CONFIG,
  type Deps,
  deleteExpiredIdempotencyKeys,
  grantReward,
  reserveIdempotency,
  verifyConnectionToken,
} from "@xom/services";
import { SQL } from "bun";
import { createApp } from "#src/app.ts";
import { type ApiConfig, loadConfig } from "#src/config/config.ts";
import { digestSubject, getClientIp, subjectFor } from "#src/shared/rate-limit.guard.ts";
import { transactionAwareDb } from "#src/shared/transaction-aware-db.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_api_test"}_http`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const ORIGIN = "http://web.test";
const webhookKey = "test-webhook";
const webhookSecret = "isolated-webhook-fixture-0123456789";

let app: NestExpressApplication;
let base: string;
let deps: Deps;
let close: () => Promise<void>;
const mailer = new ConsoleMailer(() => {});

beforeAll(async () => {
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB}`);
  await admin.close();
  const url = ADMIN.replace(/\/[^/]*$/, `/${DB}`);
  await runMigrations(url);
  const c = createDb(url);
  close = c.close;
  const clock = { now: () => new Date() };
  const diskStore = new DiskObjectStore({
    baseDir: ".data/test-api-objects",
    apiOrigin: "http://localhost:3001",
    secret: "api-test-secret-0123456789abcdef",
    clock,
  });
  deps = {
    db: c.db,
    clock,
    ids: randomIds,
    mailer,
    humanCheck: new FakeHumanCheck(),
    media: new FakeMediaProvider(),
    identity: new FakeIdentityProvider(),
    signer: EddsaTokenSigner.ephemeral(clock),
    objectStore: diskStore,
    rateLimiter: new MemoryRateLimiter(clock),
    presenceStore: new MemoryPresenceStore(clock),
    collab: new FakeCollabGateway(),
    eventBus: new MemoryEventBus(),
    config: {
      ...DEFAULT_CONFIG,
      webOrigin: ORIGIN,
      worldUrl: "ws://world.test/ws",
      refreshTokenSecret: "api-test-refresh-secret-0123456789abcdef",
      cursorSecret: "api-test-cursor-secret-0123456789abcdef",
    },
  };
  const config: ApiConfig = {
    appEnv: "test",
    databaseUrl: url,
    port: 0,
    webOrigin: ORIGIN,
    apiOrigin: "http://localhost:3001",
    worldUrl: "ws://world.test/ws",
    version: "test",
    trustCfConnectingIp: false,
  };
  app = await createApp(config, { ...deps, livekitWebhook: liveKitWebhook(webhookKey, webhookSecret) });
  await app.listen(0);
  base = `${await app.getUrl()}`.replace("[::1]", "localhost").replace("0.0.0.0", "localhost");
  (diskStore as unknown as { apiOrigin: string }).apiOrigin = base;
});

beforeEach(() => {
  (deps.rateLimiter as MemoryRateLimiter)?.clear();
});

afterAll(async () => {
  await app?.close();
  await close?.();
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.close();
});

/**
 * A tiny browser around fetch: a cookie jar that honours each cookie's `Path`, and the AccessToken kept in memory
 * (taken from any response carrying `accessToken`) sent as `Authorization: Bearer` like the web does.
 */
function client() {
  const jar = new Map<string, { value: string; path: string }>();
  const state = { accessToken: null as string | null };
  const http = async (
    path: string,
    init: RequestInit & { json?: unknown; headers?: Record<string, string>; bearer?: boolean } = {},
  ) => {
    const url = `/v1${path}`;
    const headers: Record<string, string> = {
      origin: ORIGIN,
      ...((init.headers ?? {}) as Record<string, string>),
    };
    if (init.bearer !== false && state.accessToken && headers.authorization === undefined)
      headers.authorization = `Bearer ${state.accessToken}`;
    const cookies = [...jar].filter(([, c]) => url === c.path || url.startsWith(`${c.path}/`));
    if (cookies.length) headers.cookie = cookies.map(([k, c]) => `${k}=${c.value}`).join("; ");
    if (init.json !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(`${base}${url}`, {
      ...init,
      headers,
      redirect: "manual",
      body: init.json !== undefined ? JSON.stringify(init.json) : (init.body ?? null),
    });
    for (const sc of res.headers.getSetCookie()) {
      const [pair = ""] = sc.split(";");
      const i = pair.indexOf("=");
      const name = pair.slice(0, i);
      const cookiePath = /;\s*Path=([^;]+)/i.exec(sc)?.[1] ?? "/";
      if (/Expires=Thu, 01 Jan 1970/.test(sc)) jar.delete(name);
      else jar.set(name, { value: pair.slice(i + 1), path: cookiePath });
    }
    const text = await res.text();
    // biome-ignore lint/suspicious/noExplicitAny: test helper accepts any response shape
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text; // redirects have a plain-text body
    }
    if (typeof body?.accessToken === "string") state.accessToken = body.accessToken;
    return { status: res.status, headers: res.headers, body };
  };
  return Object.assign(http, { state, jar });
}

async function login(email: string) {
  const http = client();
  const start = await http("/auth/email/start", {
    method: "POST",
    json: { email, humanCheckToken: "x" },
  });
  expect(start.status).toBe(202);
  const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
  const res = await http("/auth/email/verify", { method: "POST", json: { token } });
  expect(res.status).toBe(200);
  return { http, auth: res.body, token };
}

describe("api over HTTP", () => {
  test("search returns public xóm to anonymous visitors, within a rate limit", async () => {
    const owner = await login("search-owner@ex.vn");
    const created = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "search-space-594" },
      json: { name: "Xóm Tìm Được", templateKey: "team_office", visibility: "public" },
    });
    expect(created.status).toBe(201);
    const anonymous = client();
    const found = await anonymous(`/search?q=${encodeURIComponent("tìm được")}`);
    expect(found.status).toBe(200);
    expect(found.body.items.map((item: { spaceId?: string }) => item.spaceId)).toContain(
      created.body.spaceId,
    );
    expect(found.headers.get("RateLimit-Policy")).toContain("q=30");
    expect((await anonymous("/search")).status).toBe(400);
  });

  test("post and comment reaction summaries follow changes to the post audience", async () => {
    const author = await login("summary-author@ex.vn");
    const reader = await login("summary-reader@ex.vn");
    const anonymous = client();
    const post = await author.http("/posts", {
      method: "POST",
      json: { text: "News", audience: "public" },
    });
    expect(post.status).toBe(201);
    expect(post.body.reactionSummary).toEqual({ displayNames: [], total: 0 });
    const target = { targetKind: "post", targetId: post.body.postId };
    const comment = await author.http("/comments", { method: "POST", json: { ...target, text: "Update" } });
    expect(comment.status).toBe(201);
    expect(comment.body.reactionSummary).toEqual({ displayNames: [], total: 0 });
    for (const item of [target, { targetKind: "comment", targetId: comment.body.commentId }]) {
      const added = await reader.http("/reactions", { method: "PUT", json: { ...item, emoji: "👍" } });
      expect(added.status).toBe(204);
    }

    const path = `/posts/${post.body.postId}`;
    const comments = `/comments?targetKind=post&targetId=${post.body.postId}`;
    const summary = { displayNames: [reader.auth.user.displayName], total: 1 };
    expect((await reader.http(path)).body.reactionSummary).toEqual(summary);
    expect((await anonymous(comments)).body.items[0].reactionSummary).toEqual(summary);
    const updated = await author.http(path, { method: "PATCH", json: { audience: "followers" } });
    expect(updated.body.reactionSummary).toEqual(summary);
    for (const http of [reader.http, anonymous]) {
      expect((await http(path)).status).toBe(404);
      expect((await http(comments)).status).toBe(404);
    }
  });

  test("item read endpoints accept valid params and queries", async () => {
    const owner = await login("item-reads@ex.vn");
    const created = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "item-reads-space" },
      json: { name: "Item reads", templateKey: "team_office" },
    });
    expect(created.status).toBe(201);
    const spaceId = created.body.spaceId as string;

    const catalog = await owner.http("/items?kind=furniture");
    expect(catalog.status).toBe(200);
    const itemKey = catalog.body.items[0].itemKey as string;
    expect((await owner.http(`/items/${itemKey}`)).status).toBe(200);
    expect((await owner.http(`/spaces/${spaceId}/items?stored=false`)).status).toBe(200);
    expect((await owner.http(`/spaces/${spaceId}/purchases?limit=5`)).status).toBe(200);
  });

  test("space purchases replay receipts and reject changed intent permanently", async () => {
    const owner = await login("space-purchase-http@ex.vn");
    const other = await login("space-purchase-outsider@ex.vn");
    const userId = owner.auth.user.userId as string;
    const createShopSpace = (key: string) =>
      owner.http("/spaces", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        json: { name: "Shop test", templateKey: "team_office" },
      });
    const space = await createShopSpace("purchase-http-space-one");
    const another = await createShopSpace("purchase-http-space-two");
    expect([space.status, another.status]).toEqual([201, 201]);
    const spaceId = space.body.spaceId as string;
    const anotherId = another.body.spaceId as string;
    const path = `/spaces/${spaceId}/purchases`;
    const key = "purchase-http-key";
    const request = { method: "POST", headers: { "Idempotency-Key": key }, json: { itemKey: "easel" } };
    await adjustWallet(deps, {
      owner: { spaceId },
      currency: "coin",
      delta: 500,
      idempotencyKey: "purchase-http-fund",
    });
    const missing = await owner.http(path, { method: "POST", json: request.json });
    expect([missing.status, missing.body.error.code]).toEqual([400, "idempotency_key_missing"]);
    expect((await other.http(path, request)).status).toBe(403);
    try {
      await deps.db.$client`UPDATE items SET price = 501 WHERE item_key = 'easel'`;
      await deps.db.$client`UPDATE users SET created_at = '2000-01-01'`;
      const voting = await owner.http(path, {
        ...request,
        headers: { "Idempotency-Key": "purchase-vote-key" },
        json: { itemKey: "easel", reason: "Vẽ khi họp" },
      });
      expect([voting.status, voting.body.outcome, voting.body.vote.bought]).toEqual([
        202,
        "vote_required",
        false,
      ]);
      expect((await owner.http(`/votes/${voting.body.vote.voteId}`)).body.state).toBe("passed");
      expect((await owner.http(`/spaces/${spaceId}/votes`)).body.items).toHaveLength(1);
      expect((await owner.http(`/spaces/${spaceId}/fund`)).body.balance).toBe(500);

      await deps.db.$client`UPDATE items SET price = 500, min_space_level = 2 WHERE item_key = 'easel'`;
      const locked = await owner.http(path, request);
      expect([locked.status, locked.body.error.code]).toEqual([409, "level_required"]);

      await deps.db.$client`UPDATE items SET min_space_level = 1 WHERE item_key = 'easel'`;
      const withPlacement = {
        ...request,
        json: { ...request.json, placement: { tx: 0, ty: 0, dir: "down" } },
      };
      const blocked = await owner.http(path, withPlacement);
      expect([blocked.status, blocked.body.error.code]).toEqual([400, "validation_failed"]);
      expect((await owner.http(`/spaces/${spaceId}/fund`)).body.balance).toBe(500);
      const history = await owner.http(path);
      expect([history.status, history.body.items]).toEqual([200, []]);
      expect(await deps.db.select().from(schema.itemPurchasePublications)).toHaveLength(0);

      const [bought, replay] = await Promise.all([owner.http(path, request), owner.http(path, request)]);
      expect([bought.status, replay.status]).toEqual([201, 201]);
      expect(replay.body).toEqual(bought.body);
      const item = await owner.http("/items/easel");
      expect([item.status, item.body.itemKey]).toEqual([200, "easel"]);
      const stored = await owner.http(`/spaces/${spaceId}/items?stored=true`);
      expect(stored.status).toBe(200);
      expect(stored.body.items).toEqual([bought.body.spaceItem]);
      const recorded = await owner.http(`${path}?limit=1`);
      expect([recorded.status, recorded.body.items]).toEqual([200, [bought.body.purchase]]);
      expect(bought.body).toMatchObject({
        outcome: "completed",
        purchase: { price: 500 },
        spaceItem: { tx: null, ty: null, stored: true, placedBy: userId },
      });
      expect((await owner.http(`/spaces/${spaceId}/fund`)).body.balance).toBe(0);
      const pending = await deps.db.select().from(schema.itemPurchasePublications);
      expect(
        pending.filter(({ ledgerEntryId }) => ledgerEntryId === bought.body.purchase.purchaseId),
      ).toHaveLength(1);
      const otherPath = `/spaces/${anotherId}/purchases`;
      expect((await owner.http(otherPath, request)).body.error.code).toBe("idempotency_conflict");

      await deps.db.$client`UPDATE idempotency_keys SET created_at = now() - interval '2 days'
        WHERE user_id = ${userId} AND key = ${key}`;
      await deleteExpiredIdempotencyKeys(deps);
      const lateConflict = await owner.http(otherPath, request);
      expect([lateConflict.status, lateConflict.body.error.code]).toEqual([409, "idempotency_conflict"]);
      const lateReplay = await owner.http(path, request);
      expect([lateReplay.status, lateReplay.body]).toEqual([201, bought.body]);
    } finally {
      await deps.db.$client`UPDATE items SET price = 250, min_space_level = 1 WHERE item_key = 'fame_board'`;
    }
  });

  test("focus checks from push notifications require the session owner and publish a confirmation", async () => {
    const owner = await login("focus-confirm-owner@ex.vn");
    const other = await login("focus-confirm-other@ex.vn");
    const userId = owner.auth.user.userId as string;
    const created = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "focus-confirm-space" },
      json: { name: "Xóm tập trung", templateKey: "team_office", visibility: "private" },
    });
    expect(created.status).toBe(201);
    const focusSessionId = deps.ids.uuid();
    const checkId = deps.ids.uuid();
    await deps.db.insert(schema.focusSessions).values({
      id: focusSessionId,
      userId,
      spaceId: created.body.spaceId,
    });
    const received: BusEvent[] = [];
    const sub = await deps.eventBus.subscribe(
      { group: "api-focus-confirm", consumer: "api-test", types: ["focus.confirmed"] },
      async (event) => {
        received.push(event);
      },
    );
    try {
      const input = { method: "POST", json: { focusSessionId, checkId } };
      const path = "/me/focus-confirmations";
      expect((await client()(path, input)).status).toBe(401);
      expect(await other.http(path, input)).toMatchObject({
        status: 404,
        body: { error: { message: "Focus session not found." } },
      });
      expect((await owner.http(path, { ...input, json: { focusSessionId } })).status).toBe(400);
      expect(await owner.http(path, input)).toMatchObject({ status: 204, body: null });
      expect(await owner.http(path, input)).toMatchObject({ status: 204, body: null });
      expect(received).toMatchObject([
        { type: "focus.confirmed", data: { focusSessionId, checkId, userId } },
      ]);
      expect(received).toHaveLength(1);
    } finally {
      await sub.stop();
    }
  });

  test("the focus board returns only the caller's own sessions and minutes", async () => {
    const owner = await login("focus-board-owner@ex.vn");
    const other = await login("focus-board-other@ex.vn");
    const created = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "focus-board-space" },
      json: { name: "Xóm tập trung", templateKey: "team_office", visibility: "private" },
    });
    expect(created.status).toBe(201);
    const focusSessionId = deps.ids.uuid();
    const tz = "Asia/Ho_Chi_Minh";
    const yesterday = dayIndex(deps.clock.now().getTime(), tz) - 1;
    const startedAt = new Date(dayStart(yesterday, tz) + 12 * 60 * 60_000);
    const endedAt = new Date(startedAt.getTime() + 30 * 60_000);
    await deps.db.insert(schema.focusSessions).values({
      id: focusSessionId,
      userId: owner.auth.user.userId as string,
      spaceId: created.body.spaceId,
      startedAt,
      lastConfirmedAt: startedAt,
      endedAt,
      endReason: "stopped",
      focusedSeconds: 1800,
    });
    const minutes = (body: { daily: { minutes: number }[] }) =>
      body.daily.reduce((total, day) => total + day.minutes, 0);

    expect((await client()("/me/focus-stats")).status).toBe(401);
    expect((await client()("/me/focus-sessions")).status).toBe(401);
    expect((await owner.http("/me/focus-stats?days=0")).status).toBe(400);
    const stats = await owner.http("/me/focus-stats");
    expect(stats.status).toBe(200);
    expect(stats.body.daily).toHaveLength(7);
    expect(minutes(stats.body)).toBe(30);
    expect(minutes((await other.http("/me/focus-stats")).body)).toBe(0);
    expect((await owner.http("/me/focus-sessions")).body).toMatchObject({
      items: [{ focusSessionId, focusedMinutes: 30, endReason: "stopped" }],
      nextCursor: null,
    });
    expect((await other.http("/me/focus-sessions")).body).toEqual({ items: [], nextCursor: null });
  });

  test("push subscription endpoint ownership transfers and deletion is scoped to the current user", async () => {
    const firstOwner = await login("push-first-owner@ex.vn");
    const nextOwner = await login("push-next-owner@ex.vn");
    const endpoint = "https://fcm.googleapis.com/subscription/token";
    const query = new URLSearchParams({ endpoint });

    const unauthenticated = await client()("/push-subscriptions", {
      method: "POST",
      json: { endpoint, keys: { p256dh: "key-one", auth: "auth-one" } },
    });
    expect(unauthenticated.status).toBe(401);

    expect(
      (
        await firstOwner.http("/push-subscriptions", {
          method: "POST",
          json: { endpoint, keys: { p256dh: "key-one", auth: "auth-one" } },
        })
      ).status,
    ).toBe(204);
    expect(
      (
        await nextOwner.http("/push-subscriptions", {
          method: "POST",
          json: { endpoint, keys: { p256dh: "key-two", auth: "auth-two" } },
        })
      ).status,
    ).toBe(204);

    const rows = (await deps.db.select().from(schema.pushSubscriptions)).filter(
      (row) => row.endpoint === endpoint,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: nextOwner.auth.user.userId,
      endpoint,
      p256dh: "key-two",
      auth: "auth-two",
    });

    expect((await firstOwner.http(`/push-subscriptions?${query}`, { method: "DELETE" })).status).toBe(204);
    const afterWrongOwnerDelete = (await deps.db.select().from(schema.pushSubscriptions)).filter(
      (row) => row.endpoint === endpoint,
    );
    expect(afterWrongOwnerDelete).toHaveLength(1);

    expect((await nextOwner.http(`/push-subscriptions?${query}`, { method: "DELETE" })).status).toBe(204);
    const afterDelete = (await deps.db.select().from(schema.pushSubscriptions)).filter(
      (row) => row.endpoint === endpoint,
    );
    expect(afterDelete).toHaveLength(0);
  });

  test("F-MED-11: creating a team office provisions the room B recorder once", async () => {
    const owner = await login("recorder-owner@ex.vn");
    const create = () =>
      owner.http("/spaces", {
        method: "POST",
        headers: { "Idempotency-Key": "meeting-b-recorder-340" },
        json: { name: "Xóm thử", templateKey: "team_office", visibility: "private" },
      });
    const created = await create();
    expect(created.status).toBe(201);
    const spaceId = created.body.spaceId as string;
    expect((await create()).body.spaceId).toBe(spaceId);
    const room = (await deps.db.select().from(schema.zones)).find(
      (zone) => zone.spaceId === spaceId && zone.zoneKey === "meeting-b",
    );
    expect(room).toBeDefined();
    const devices = (await deps.db.select().from(schema.spaceItems)).filter(
      (item) => item.spaceId === spaceId && item.itemKey === "recorder",
    );
    expect(devices).toHaveLength(1);
    expect(devices[0]).toMatchObject({
      zoneId: room?.id,
      templateObjectKey: "meeting-b-recorder",
      builtin: true,
      ledgerEntryId: null,
      placedBy: null,
    });
  });

  test("F-ADM-01/03: templates, discovery, join and open zones follow the approved scope", async () => {
    const owner = await login("discovery-owner@ex.vn");
    const member = await login("discovery-member@ex.vn");
    const created = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "discovery-space-112" },
      json: { name: "Xóm khám phá", templateKey: "team_office", visibility: "public" },
    });
    expect(created.status).toBe(201);
    const spaceId = created.body.spaceId as string;
    const anonymous = client();
    const templates = await anonymous("/templates");
    expect(templates.status).toBe(200);
    expect(
      templates.body.items.map((template: { templateKey: string; maxMembers: number }) => [
        template.templateKey,
        template.maxMembers,
      ]),
    ).toEqual([
      ["team_office", 50],
      ["club_house", 50],
      ["class_hall", 50],
      ["cozy_house", 50],
    ]);
    const listed = await anonymous(`/spaces?q=${encodeURIComponent("Xóm khám phá")}`);
    expect(listed.status).toBe(200);
    expect(listed.body.items.map((space: { spaceId: string }) => space.spaceId)).toContain(spaceId);
    expect((await anonymous(`/spaces/${spaceId}/members`, { method: "POST" })).status).toBe(401);
    const joined = await member.http(`/spaces/${spaceId}/members`, { method: "POST" });
    expect(joined.status).toBe(201);
    expect(joined.body.role).toBe("member");
    const zones = await member.http(`/spaces/${spaceId}/zones`);
    expect(zones.status).toBe(200);
    const zoneId = zones.body.items[0].zoneId as string;
    expect(
      zones.body.items.every(
        (zone: { privacy: string; accessCount: number }) => zone.privacy === "open" && zone.accessCount === 0,
      ),
    ).toBe(true);
    expect((await owner.http(`/zones/${zoneId}/access`)).status).toBe(404);
    expect(
      (await owner.http(`/zones/${zoneId}/access`, { method: "PUT", json: { userIds: [] } })).status,
    ).toBe(404);
  });

  test("join requests: ask, list, approve, cancel (F-ADM-03)", async () => {
    const owner = await login("join-owner@ex.vn");
    const asker = await login("join-asker@ex.vn");
    const created = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "join-request-space" },
      json: { name: "Xóm cần duyệt", templateKey: "team_office", visibility: "public" },
    });
    const spaceId = created.body.spaceId as string;
    const updated = await owner.http(`/spaces/${spaceId}`, {
      method: "PATCH",
      json: { joinPolicy: "approval" },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.joinPolicy).toBe("approval");

    const path = `/spaces/${spaceId}/join-requests`;
    expect((await client()(path, { method: "POST" })).status).toBe(401);
    expect((await asker.http(`/spaces/${spaceId}/members`, { method: "POST" })).status).toBe(403);
    expect((await asker.http(`${path}/me`)).status).toBe(404);
    const first = await asker.http(path, { method: "POST" });
    expect(first.status).toBe(201);
    expect(first.body.state).toBe("pending");
    const firstPath = `/join-requests/${first.body.joinRequestId}`;
    expect((await asker.http(firstPath, { method: "DELETE" })).status).toBe(204);
    expect((await asker.http(`${path}/me`)).body.state).toBe("cancelled");

    const second = await asker.http(path, { method: "POST" });
    const secondPath = `/join-requests/${second.body.joinRequestId}`;
    expect((await asker.http(path)).status).toBe(403);
    const listed = await owner.http(path);
    expect(listed.status).toBe(200);
    expect(listed.body.items.map((item: { joinRequestId: string }) => item.joinRequestId)).toEqual([
      second.body.joinRequestId,
    ]);
    expect((await owner.http(secondPath, { method: "PATCH", json: { decision: "pending" } })).status).toBe(
      400,
    );
    const approved = await owner.http(secondPath, { method: "PATCH", json: { decision: "approved" } });
    expect(approved.status).toBe(200);
    expect(approved.body.state).toBe("approved");
    expect((await asker.http(`/spaces/${spaceId}`)).body.myRole).toBe("member");
    expect((await asker.http(path, { method: "POST" })).status).toBe(409);
  });

  test("bans and reports over HTTP (F-ADM-05)", async () => {
    const owner = await login("ban-owner@ex.vn");
    const member = await login("ban-member@ex.vn");
    const created = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "ban-space-113" },
      json: { name: "Xóm kiểm duyệt", templateKey: "team_office" },
    });
    const spaceId = created.body.spaceId as string;
    const invite = await owner.http(`/spaces/${spaceId}/invites`, { method: "POST", json: {} });
    const acceptPath = `/invites/${invite.body.code}/accept`;
    const joined = await member.http(acceptPath, { method: "POST" });
    const userId = joined.body.user.userId as string;

    const post = await owner.http("/posts", { method: "POST", json: { text: "Bài đăng", spaceId } });
    const report = { targetKind: "post", targetId: post.body.postId, reason: "spam" };
    expect((await client()("/reports", { method: "POST", json: report })).status).toBe(401);
    const reported = await member.http("/reports", { method: "POST", json: report });
    expect(reported.status).toBe(201);
    expect((await member.http("/reports", { method: "POST", json: report })).status).toBe(409);
    const reportsPath = `/spaces/${spaceId}/reports`;
    expect((await member.http(reportsPath)).status).toBe(403);
    const listed = await owner.http(`${reportsPath}?state=open`);
    expect(listed.status).toBe(200);
    expect(listed.body.items[0].reportId).toBe(reported.body.reportId);
    expect((await owner.http(`${reportsPath}?state=invalid`)).status).toBe(400);
    const reportPath = `/reports/${reported.body.reportId}`;
    const dismiss = { method: "PATCH", json: { state: "dismissed" } };
    expect((await member.http(reportPath, dismiss)).status).toBe(403);
    expect((await owner.http(reportPath, dismiss)).body.state).toBe("dismissed");

    const bansPath = `/spaces/${spaceId}/bans`;
    expect((await client()(bansPath, { method: "POST", json: { userId } })).status).toBe(401);
    expect((await member.http(bansPath, { method: "POST", json: { userId } })).status).toBe(403);
    expect((await member.http(bansPath)).status).toBe(403);
    expect(
      (await owner.http(bansPath, { method: "POST", json: { userId, reason: "x".repeat(501) } })).status,
    ).toBe(400);
    expect((await owner.http(bansPath, { method: "POST", json: { userId, reason: "Spam" } })).status).toBe(
      204,
    );
    expect((await owner.http(bansPath)).body.items).toMatchObject([{ user: { userId }, reason: "Spam" }]);
    expect((await member.http(`/spaces/${spaceId}`)).status).toBe(404);
    expect((await member.http(acceptPath, { method: "POST" })).status).toBe(403);
    expect((await owner.http(`${bansPath}/${userId}`, { method: "DELETE" })).status).toBe(204);
    expect((await member.http(acceptPath, { method: "POST" })).status).toBe(201);
  });

  test("login, me, space, invite, members, connection token, logout", async () => {
    const owner = await login("owner@ex.vn");
    expect(owner.auth.user.email).toBe("owner@ex.vn");

    // the magic link is single use
    const again = await owner.http("/auth/email/verify", { method: "POST", json: { token: owner.token } });
    expect(again.status).toBe(410);
    expect(again.body.error.code).toBe("gone");

    const me = await owner.http("/me");
    expect(me.status).toBe(200);
    expect(me.body.needsOnboarding).toBe(true);

    // Bearer AccessToken alone works: no cookie, no Origin
    const bearer = await fetch(`${base}/v1/me`, {
      headers: { authorization: `Bearer ${owner.auth.accessToken}` },
    });
    expect(bearer.status).toBe(200);

    const patched = await owner.http("/me", {
      method: "PATCH",
      json: { displayName: "Chủ Xóm", handle: "chu_xom" },
    });
    expect(patched.body).toMatchObject({ displayName: "Chủ Xóm", handle: "chu_xom" });

    const noKey = await owner.http("/spaces", {
      method: "POST",
      json: { name: "Xóm A", templateKey: "team_office" },
    });
    expect(noKey.status).toBe(400);
    expect(noKey.body.error.code).toBe("idempotency_key_missing");
    const bad = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "k-12345678" },
      json: { name: "", templateKey: "team_office" },
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("validation_failed");

    const created = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "k-12345679" },
      json: { name: "Xóm A", templateKey: "team_office" },
    });
    expect(created.status).toBe(201);
    const spaceId = created.body.spaceId as string;
    expect(created.body.myRole).toBe("owner");

    const mine = await owner.http("/me/spaces");
    expect(mine.body.items[0].space.spaceId).toBe(spaceId);

    const invite = await owner.http(`/spaces/${spaceId}/invites`, { method: "POST", json: {} });
    expect(invite.status).toBe(201);

    const friend = await login("friend@ex.vn");
    expect((await friend.http(`/spaces/${spaceId}`)).status).toBe(404); // private, not a member
    const preview = await friend.http(`/invites/${invite.body.code}`);
    expect(preview.body).toMatchObject({ spaceId, valid: true });
    const accepted = await friend.http(`/invites/${invite.body.code}/accept`, { method: "POST" });
    expect(accepted.status).toBe(201);
    expect(accepted.body.role).toBe("member");

    const members = await owner.http(`/spaces/${spaceId}/members`);
    expect(members.body.items).toHaveLength(2);

    // member cannot change roles; owner can
    const forbidden = await friend.http(`/spaces/${spaceId}/members/${accepted.body.user.userId}`, {
      method: "PATCH",
      json: { role: "admin" },
    });
    expect(forbidden.status).toBe(403);
    const promoted = await owner.http(`/spaces/${spaceId}/members/${accepted.body.user.userId}`, {
      method: "PATCH",
      json: { role: "admin" },
    });
    expect(promoted.body.role).toBe("admin");

    // member settings: get defaults, patch, check revision conflict, 404 for outsider
    const outsider = await login("outsider@ex.vn");
    expect((await outsider.http(`/spaces/${spaceId}/members/me/settings`)).status).toBe(404);

    const initSettings = await friend.http(`/spaces/${spaceId}/members/me/settings`);
    expect(initSettings.status).toBe(200);
    expect(initSettings.body).toMatchObject({
      version: 1,
      revision: 0,
      muteSpace: false,
      muteSpaceChat: false,
      pinned: false,
    });

    const patchedSettings = await friend.http(`/spaces/${spaceId}/members/me/settings`, {
      method: "PATCH",
      json: { revision: 0, muteSpace: true, pinned: true },
    });
    expect(patchedSettings.status).toBe(200);
    expect(patchedSettings.body).toMatchObject({
      version: 1,
      revision: 1,
      muteSpace: true,
      pinned: true,
    });

    // conflict when sending outdated revision
    const stalePatch = await friend.http(`/spaces/${spaceId}/members/me/settings`, {
      method: "PATCH",
      json: { revision: 0, muteSpace: false },
    });
    expect(stalePatch.status).toBe(409);

    // connection token: shape from the contract, consumed once by "world"
    const ct = await friend.http("/connection-tokens", { method: "POST", json: { spaceId } });
    expect(ct.status).toBe(201);
    expect(ct.body.worldUrl).toBe("ws://world.test/ws");
    const verified = await verifyConnectionToken(deps, ct.body.connectionToken);
    expect(verified).toMatchObject({ spaceId, role: "admin" });
    await expect(verifyConnectionToken(deps, ct.body.connectionToken)).rejects.toThrow();

    // leaving; owner cannot
    expect((await owner.http(`/spaces/${spaceId}/members/me`, { method: "DELETE" })).status).toBe(409);
    expect((await friend.http(`/spaces/${spaceId}/members/me`, { method: "DELETE" })).status).toBe(204);

    // refresh rotates the cookie and hands out a new AccessToken; logout revokes the chain
    const oldCookie = owner.http.jar.get("xom_rt")?.value;
    const refreshed = await owner.http("/auth/refresh", { method: "POST" });
    expect(refreshed.status).toBe(200);
    expect(owner.http.jar.get("xom_rt")?.value).not.toBe(oldCookie);
    expect((await owner.http("/me")).status).toBe(200);
    expect((await owner.http("/auth/logout", { method: "POST" })).status).toBe(204);
    expect(owner.http.jar.has("xom_rt")).toBe(false);
    const after = await fetch(`${base}/v1/auth/refresh`, {
      method: "POST",
      headers: { origin: ORIGIN, cookie: `xom_rt=${oldCookie}` },
    });
    expect(after.status).toBe(401);
    expect((await after.json()).error.code).toBe("unauthenticated");
  });

  test("refresh cookie is exactly HttpOnly; Secure; SameSite=Lax; Path=/v1/auth (APP_ENV=test too)", async () => {
    const http = client();
    await http("/auth/email/start", {
      method: "POST",
      json: { email: "cookie@ex.vn", humanCheckToken: "x" },
    });
    const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
    const res = await fetch(`${base}/v1/auth/email/verify`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ token }),
    });
    const attrsOf = (sc: string) =>
      sc
        .split(";")
        .slice(1)
        .map((a) => a.trim())
        .filter((a) => !/^Expires=/i.test(a))
        .sort();
    const expected = ["HttpOnly", "Path=/v1/auth", "SameSite=Lax", "Secure"];
    const sc = res.headers.getSetCookie().find((c) => c.startsWith("xom_rt=")) ?? "";
    expect(attrsOf(sc)).toEqual(expected);
    // rotated and cleared cookies carry the same attributes
    const refreshed = await fetch(`${base}/v1/auth/refresh`, {
      method: "POST",
      headers: { origin: ORIGIN, cookie: sc.split(";")[0] ?? "" },
    });
    expect(refreshed.status).toBe(200);
    const rotated = refreshed.headers.getSetCookie().find((c) => c.startsWith("xom_rt=")) ?? "";
    expect(attrsOf(rotated)).toEqual(expected);
    const out = await fetch(`${base}/v1/auth/logout`, {
      method: "POST",
      headers: { origin: ORIGIN, cookie: rotated.split(";")[0] ?? "" },
    });
    expect(out.status).toBe(204);
    const cleared = out.headers.getSetCookie().find((c) => c.startsWith("xom_rt=")) ?? "";
    expect(attrsOf(cleared)).toEqual(expected);
  });

  test("AccessToken is a JWT EdDSA with kid, claims sub/iat/exp/iss/aud, verifiable with the JWKS", async () => {
    const { auth } = await login("jwt@ex.vn");
    const [h = "", p = "", s = ""] = (auth.accessToken as string).split(".");
    const dec = (x: string) => JSON.parse(Buffer.from(x, "base64url").toString("utf8"));
    const header = dec(h);
    const claims = dec(p);
    expect(header.alg).toBe("EdDSA");
    expect(header.kid).toBeString();
    expect(Object.keys(claims).sort()).toEqual(["aud", "exp", "iat", "iss", "sub"]);
    expect(claims.sub).toBe(auth.user.userId);
    expect(claims.iss).toBe("https://api.xom.app");
    expect(claims.aud).toBe("xom");
    expect(claims.exp).toBe(claims.iat + 900);
    expect(Date.parse(auth.accessTokenExpiresAt) / 1000).toBeCloseTo(claims.exp, -1);

    const res = await fetch(`${base}/.well-known/jwks.json`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=3600");
    const jwks = await res.json();
    const jwk = jwks.keys.find((k: { kid: string }) => k.kid === header.kid);
    expect(jwk).toMatchObject({ kty: "OKP", crv: "Ed25519", alg: "EdDSA", use: "sig", kid: header.kid });
    expect(jwk.d).toBeUndefined(); // never the private part
    // verified with WebCrypto directly, independent of the signing library
    const key = await crypto.subtle.importKey(
      "jwk",
      { kty: "OKP", crv: "Ed25519", x: jwk.x },
      "Ed25519",
      false,
      ["verify"],
    );
    const ok = await crypto.subtle.verify(
      "Ed25519",
      key,
      Buffer.from(s, "base64url"),
      new TextEncoder().encode(`${h}.${p}`),
    );
    expect(ok).toBe(true);
    // a JWKS outside /v1 only
    expect((await fetch(`${base}/v1/.well-known/jwks.json`)).status).toBe(404);
  });

  test("Bearer endpoints ignore the cookie: cookie-only is 401; bad or foreign tokens are 401", async () => {
    const { http } = await login("bearer-only@ex.vn");
    const rt = http.jar.get("xom_rt")?.value;
    expect(rt).toBeString();
    const cookieOnly = await fetch(`${base}/v1/me`, { headers: { origin: ORIGIN, cookie: `xom_rt=${rt}` } });
    expect(cookieOnly.status).toBe(401);
    expect((await cookieOnly.json()).error.code).toBe("unauthenticated");
    for (const authorization of ["Bearer garbage", "Basic abc", `Bearer ${rt}`]) {
      const r = await fetch(`${base}/v1/me`, { headers: { authorization } });
      expect(r.status).toBe(401);
    }
    // optional endpoints: anonymous without a token, 401 with a broken one
    expect((await fetch(`${base}/v1/users/nobody_here`)).status).toBe(404);
    expect(
      (await fetch(`${base}/v1/users/nobody_here`, { headers: { authorization: "Bearer garbage" } })).status,
    ).toBe(401);
  });

  test("health is public", async () => {
    const r = await fetch(`${base}/v1/health`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, version: "test" });
  });

  test("magic link login returns the page to go back to, filtered against open redirect", async () => {
    const http = client();
    for (const [email, redirectPath, expected] of [
      ["back1@ex.vn", "/invite/abc123", "/invite/abc123"],
      ["back2@ex.vn", "//evil.test", null],
    ] as const) {
      await http("/auth/email/start", {
        method: "POST",
        json: { email, humanCheckToken: "x", redirectPath },
      });
      const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
      const res = await http("/auth/email/verify", { method: "POST", json: { token } });
      expect(res.status).toBe(200);
      expect(res.body.redirectPath).toBe(expected);
    }
  });

  test("a missing or refused human check token is human_check_failed and sends no mail", async () => {
    const accept = deps.humanCheck.verify;
    deps.humanCheck.verify = async (token) => token === "good";
    try {
      const send = (json: object) => client()("/auth/email/start", { method: "POST", json });
      const before = mailer.sent.length;
      for (const json of [{ email: "bot@ex.vn" }, { email: "bot@ex.vn", humanCheckToken: "bad" }]) {
        const res = await send(json);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe("human_check_failed");
      }
      expect(mailer.sent.length).toBe(before);
      expect((await send({ email: "bot@ex.vn", humanCheckToken: "good" })).status).toBe(202);
      expect(mailer.sent.length).toBe(before + 1);
    } finally {
      deps.humanCheck.verify = accept;
    }
  });

  test("a human check that cannot be reached is 503 unavailable and sends no mail", async () => {
    const accept = deps.humanCheck.verify;
    deps.humanCheck.verify = async () => {
      throw new Error("network down");
    };
    try {
      const before = mailer.sent.length;
      const res = await client()("/auth/email/start", {
        method: "POST",
        json: { email: "down@ex.vn", humanCheckToken: "x" },
      });
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe("unavailable");
      expect(mailer.sent.length).toBe(before);
    } finally {
      deps.humanCheck.verify = accept;
    }
  });

  test("a second magic link within the cooldown still answers 202 but sends no mail", async () => {
    const http = client();
    const ask = () =>
      http("/auth/email/start", { method: "POST", json: { email: "twice@ex.vn", humanCheckToken: "x" } });
    expect((await ask()).status).toBe(202);
    const before = mailer.sent.length;
    expect((await ask()).status).toBe(202);
    expect(mailer.sent.length).toBe(before);
  });

  test("cookie endpoints need an allowed Origin (403 forbidden); Bearer endpoints do not check it", async () => {
    const { http } = await login("csrf@ex.vn");
    for (const path of ["/auth/refresh", "/auth/logout"]) {
      for (const origin of ["http://evil.test", ""]) {
        const r = await http(path, { method: "POST", headers: { origin } });
        expect(r.status).toBe(403);
        expect(r.body.error.code).toBe("forbidden");
      }
    }
    // the chain is untouched by the refused calls
    expect((await http("/auth/refresh", { method: "POST" })).status).toBe(200);
    // Bearer endpoints: a foreign or missing Origin is fine (a cross-site page cannot attach the header)
    const created = await http("/spaces", {
      method: "POST",
      json: { name: "Xóm lạ", templateKey: "team_office" },
      headers: { origin: "http://evil.test", "idempotency-key": crypto.randomUUID() },
    });
    expect(created.status).toBe(201);
    const noOrigin = await fetch(`${base}/v1/me`, {
      headers: { authorization: `Bearer ${http.state.accessToken}` },
    });
    expect(noOrigin.status).toBe(200);
    // cookie endpoints without the cookie: 401
    const noCookie = await fetch(`${base}/v1/auth/refresh`, { method: "POST", headers: { origin: ORIGIN } });
    expect(noCookie.status).toBe(401);
  });

  test("a body that is not JSON is 400 bad_request", async () => {
    const { http } = await login("form@ex.vn");
    const form = await http("/auth/email/start", {
      method: "POST",
      body: "email=a@b.vn",
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(form.status).toBe(400);
    expect(form.body.error.code).toBe("bad_request");
    const text = await http("/me", { method: "PATCH", body: "x", headers: { "content-type": "text/plain" } });
    expect(text.status).toBe(400);
    expect(text.body.error.code).toBe("bad_request");
  });

  test("CORS allows only WEB_ORIGIN, with credentials", async () => {
    const ok = await fetch(`${base}/v1/me`, { headers: { origin: ORIGIN } });
    expect(ok.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(ok.headers.get("access-control-allow-credentials")).toBe("true");
    const evil = await fetch(`${base}/v1/me`, { headers: { origin: "http://evil.test" } });
    expect(evil.headers.get("access-control-allow-origin")).not.toBe("http://evil.test");
  });

  test("Google flow redirects, binds the state to a cookie, and rejects a foreign state", async () => {
    const http = client();
    const start = await http("/auth/google/start?redirectPath=/s/x");
    expect(start.status).toBe(302);
    const location = new URL(start.headers.get("location")!);
    const cb = await http(
      `/auth/google/callback?code=${encodeURIComponent("g@ex.vn")}&state=${location.searchParams.get("state")}`,
    );
    expect(cb.status).toBe(302);
    expect(cb.headers.get("location")).toBe(`${ORIGIN}/s/x`);
    // the web loads the page and gets its AccessToken from the refresh cookie
    expect((await http("/auth/refresh", { method: "POST" })).status).toBe(200);
    expect((await http("/me")).body.email).toBe("g@ex.vn");

    const stranger = client(); // no oauth cookie
    const bad = await stranger(
      `/auth/google/callback?code=g2%40ex.vn&state=${location.searchParams.get("state")}`,
    );
    expect(bad.status).toBe(302);
    expect(bad.headers.get("location")).toContain("/login?error=bad_request");
  });

  test("unknown route and bad JSON use ErrorBody", async () => {
    const r = await fetch(`${base}/v1/nope`);
    expect(r.status).toBe(404);
    expect((await r.json()).error.code).toBe("not_found");
    const bad = await fetch(`${base}/v1/auth/email/start`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: "{",
    });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBeDefined();
  });

  test("profile: public view, follower counts, followedByMe, 404 for deleted/unknown", async () => {
    const userA = await login("user_a@ex.vn");
    await userA.http("/me", {
      method: "PATCH",
      json: { displayName: "User Alpha", handle: "user_alpha", bio: "Xin chào" },
    });

    const userB = await login("user_b@ex.vn");
    await userB.http("/me", {
      method: "PATCH",
      json: { displayName: "User Beta", handle: "user_beta" },
    });

    // 404 for unknown handle
    const notFoundRes = await client()("/users/non_existent_handle");
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe("not_found");

    // Unauthenticated view of User Alpha
    const publicProfile = await client()("/users/user_alpha");
    expect(publicProfile.status).toBe(200);
    expect(publicProfile.body).toMatchObject({
      handle: "user_alpha",
      displayName: "User Alpha",
      bio: "Xin chào",
      followerCount: 0,
      followingCount: 0,
      followedByMe: null,
      followsMe: null,
      userLevel: 1,
    });
    expect(publicProfile.body.email).toBeUndefined();

    // Authenticated view of User Alpha from User Beta (not following yet)
    const authProfile = await userB.http("/users/user_alpha");
    expect(authProfile.status).toBe(200);
    expect(authProfile.body.followedByMe).toBe(false);

    // User Beta follows User Alpha via POST /follows
    const followRes = await userB.http("/follows", {
      method: "POST",
      json: { targetKind: "user", targetId: userA.auth.user.userId },
    });
    expect(followRes.status).toBe(204);

    // Following again is idempotent (204)
    const repeatFollow = await userB.http("/follows", {
      method: "POST",
      json: { targetKind: "user", targetId: userA.auth.user.userId },
    });
    expect(repeatFollow.status).toBe(204);

    // Self follow rejected (400 validation_failed)
    const selfFollow = await userA.http("/follows", {
      method: "POST",
      json: { targetKind: "user", targetId: userA.auth.user.userId },
    });
    expect(selfFollow.status).toBe(400);
    expect(selfFollow.body.error.code).toBe("validation_failed");

    // Space follow rejected (400 validation_failed)
    const spaceFollow = await userB.http("/follows", {
      method: "POST",
      json: { targetKind: "space", targetId: userA.auth.user.userId },
    });
    expect(spaceFollow.status).toBe(400);
    expect(spaceFollow.body.error.code).toBe("validation_failed");

    // Now User Alpha has 1 follower, followedByMe is true for User Beta
    const afterFollow = await userB.http("/users/user_alpha");
    expect(afterFollow.status).toBe(200);
    expect(afterFollow.body.followerCount).toBe(1);
    expect(afterFollow.body.followedByMe).toBe(true);

    // User Beta profile has followingCount = 1
    const betaProfile = await client()("/users/user_beta");
    expect(betaProfile.body.followingCount).toBe(1);

    // Check listFollowers
    const followers = await client()(`/users/${userA.auth.user.userId}/followers`);
    expect(followers.status).toBe(200);
    expect(followers.body.items).toHaveLength(1);
    expect(followers.body.items[0]).toMatchObject({
      userId: userB.auth.user.userId,
      handle: "user_beta",
    });

    // Check listFollowing
    const following = await client()(`/users/${userB.auth.user.userId}/following`);
    expect(following.status).toBe(200);
    expect(following.body.items).toHaveLength(1);
    expect(following.body.items[0]).toMatchObject({
      targetKind: "user",
      targetId: userA.auth.user.userId,
      name: "User Alpha",
      handle: "user_alpha",
    });

    // Unfollow via DELETE /follows?targetKind=user&targetId=...
    const unfollowRes = await userB.http(`/follows?targetKind=user&targetId=${userA.auth.user.userId}`, {
      method: "DELETE",
    });
    expect(unfollowRes.status).toBe(204);

    // Unfollow again when not following is also 204
    const repeatUnfollow = await userB.http(`/follows?targetKind=user&targetId=${userA.auth.user.userId}`, {
      method: "DELETE",
    });
    expect(repeatUnfollow.status).toBe(204);

    // Now follower count is 0
    const afterUnfollow = await client()("/users/user_alpha");
    expect(afterUnfollow.body.followerCount).toBe(0);
  });

  test("online friends need a session and return only the user summary and the space", async () => {
    expect((await client()("/me/friends/online")).status).toBe(401);
    const viewer = await login("online_viewer@ex.vn");
    const friend = await login("online_friend@ex.vn");
    const viewerId: string = viewer.auth.user.userId;
    const friendId: string = friend.auth.user.userId;
    for (const [from, targetId] of [
      [viewer, friendId],
      [friend, viewerId],
    ] as const) {
      const followed = await from.http("/follows", {
        method: "POST",
        json: { targetKind: "user", targetId },
      });
      expect(followed.status).toBe(204);
    }
    const spaceId = Bun.randomUUIDv7();
    await deps.db.transaction(async (tx) => {
      await tx.insert(schema.spaces).values({
        id: spaceId,
        name: "Nhóm CTDL",
        templateKey: "team_office",
        visibility: "public",
        createdBy: friendId,
      });
      await tx.insert(schema.spaceMembers).values({ spaceId, userId: friendId, role: "owner" });
    });
    expect((await viewer.http("/me/friends/online")).body).toEqual({ items: [] });

    await deps.presenceStore.set(spaceId, friendId, {
      state: "online",
      activity: "focusing",
      zoneId: "room-a",
      connectedAt: Date.now(),
    });
    const online = await viewer.http("/me/friends/online");
    expect(online.status).toBe(200);
    expect(ListOnlineFriendsResponse.parse(online.body)).toEqual(online.body);
    expect(online.body.items).toEqual([
      { user: expect.objectContaining({ userId: friendId }), spaceId, spaceName: "Nhóm CTDL" },
    ]);
    expect(JSON.stringify(online.body)).not.toContain("room-a");
    expect(JSON.stringify(online.body)).not.toContain("focusing");
  });

  test("settings: get defaults, patch deep merge, optimistic lock conflict 409", async () => {
    const user = await login("settings_user@ex.vn");

    // GET /me/settings returns defaults
    const s1 = await user.http("/me/settings");
    expect(s1.status).toBe(200);
    expect(s1.body).toMatchObject({
      version: 1,
      revision: 0,
      theme: "system",
      locale: "vi",
      timeZone: "Asia/Ho_Chi_Minh",
      privacy: {
        dmFrom: "shared_spaces",
        presenceVisibleTo: "friends",
        showFocusing: true,
      },
      focus: {
        defaultRhythm: "free",
        checkViaPush: true,
        autoJoinZoneRhythm: "ask",
      },
      display: {
        showChatBubbles: true,
      },
      reducedMotion: "system",
    });
    expect(s1.body.notifications.meetup_starting).toEqual({
      in_app: true,
      push: true,
      email: false,
    });

    // PATCH /me/settings with partial privacy (deep merge)
    const patch1 = await user.http("/me/settings", {
      method: "PATCH",
      json: { privacy: { dmFrom: "everyone" } },
    });
    expect(patch1.status).toBe(200);
    expect(patch1.body.revision).toBe(1);
    expect(patch1.body.privacy).toEqual({
      dmFrom: "everyone",
      presenceVisibleTo: "friends",
      showFocusing: true,
    });

    const badJoin = await user.http("/me/settings", {
      method: "PATCH",
      json: { focus: { autoJoinZoneRhythm: "sometimes" } },
    });
    expect(badJoin.status).toBe(400);

    // PATCH /me/settings updating another field with revision matching
    const patch2 = await user.http("/me/settings", {
      method: "PATCH",
      json: { revision: 1, privacy: { showFocusing: false }, theme: "dark" },
    });
    expect(patch2.status).toBe(200);
    expect(patch2.body.revision).toBe(2);
    expect(patch2.body.theme).toBe("dark");
    expect(patch2.body.privacy).toEqual({
      dmFrom: "everyone",
      presenceVisibleTo: "friends",
      showFocusing: false,
    });

    // Subsequent GET returns latest settings
    const s2 = await user.http("/me/settings");
    expect(s2.status).toBe(200);
    expect(s2.body.revision).toBe(2);
    expect(s2.body.theme).toBe("dark");
    expect(s2.body.privacy.dmFrom).toBe("everyone");
    expect(s2.body.privacy.showFocusing).toBe(false);

    // Conflict when sending outdated revision
    const conflictRes = await user.http("/me/settings", {
      method: "PATCH",
      json: { revision: 1, theme: "light" },
    });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe("conflict");
    expect(conflictRes.body.error.details).toBeDefined();
    expect(conflictRes.body.error.details.current.revision).toBe(2);

    // Rejects invalid timeZone string
    const invalidTzRes = await user.http("/me/settings", {
      method: "PATCH",
      json: { timeZone: "abc" },
    });
    expect(invalidTzRes.status).toBe(400);
    expect(invalidTzRes.body.error.code).toBe("validation_failed");

    // Accepts valid timeZone string
    const aliasTzRes = await user.http("/me/settings", {
      method: "PATCH",
      json: { timeZone: "Asia/Saigon" },
    });
    expect(aliasTzRes.status).toBe(200);
    expect(aliasTzRes.body.timeZone).toBe("Asia/Ho_Chi_Minh");

    const validTzRes = await user.http("/me/settings", {
      method: "PATCH",
      json: { timeZone: "Asia/Bangkok" },
    });
    expect(validTzRes.status).toBe(200);
    expect(validTzRes.body.timeZone).toBe("Asia/Bangkok");

    const lowerTzRes = await user.http("/me/settings", {
      method: "PATCH",
      json: { timeZone: "asia/bangkok" },
    });
    expect(lowerTzRes.status).toBe(400);
    expect(lowerTzRes.body.error.code).toBe("validation_failed");
  });

  test("profile photo upload, dev object store and photoKey lifecycle", async () => {
    const userA = await login("photo-a@ex.vn");
    const userB = await login("photo-b@ex.vn");

    // 1. Request PNG upload is rejected (only webp, jpeg allowed)
    const pngRes = await userA.http("/me/photo-uploads", {
      method: "POST",
      json: { contentType: "image/png", sizeBytes: 5000 },
    });
    expect(pngRes.status).toBe(400);
    expect(pngRes.body.error.code).toBe("validation_failed");

    // 2. Request WebP upload
    const webpTicket = await userA.http("/me/photo-uploads", {
      method: "POST",
      json: { contentType: "image/webp", sizeBytes: 10_000 },
    });
    expect(webpTicket.status).toBe(201);
    expect(webpTicket.body.photoKey).toMatch(
      new RegExp(`^users/${userA.auth.user.userId}/photo/[0-9a-f-]{36}\\.webp$`),
    );

    // Trying to attach before PUT returns 400
    const earlyPatch = await userA.http("/me", {
      method: "PATCH",
      json: { photoKey: webpTicket.body.photoKey },
    });
    expect(earlyPatch.status).toBe(400);
    expect(earlyPatch.body.error.code).toBe("validation_failed");

    // PUT the WebP file to uploadUrl
    const webpData = Buffer.from("simulated-webp-binary-content");
    const putWebpRes = await fetch(webpTicket.body.uploadUrl, {
      method: "PUT",
      headers: webpTicket.body.uploadHeaders,
      body: webpData,
    });
    expect(putWebpRes.status).toBe(200);

    // User B trying to attach User A's photoKey returns 400 (IDOR)
    const stealPatch = await userB.http("/me", {
      method: "PATCH",
      json: { photoKey: webpTicket.body.photoKey },
    });
    expect(stealPatch.status).toBe(400);
    expect(stealPatch.body.error.code).toBe("validation_failed");

    // User A attaches photoKey
    const patchA = await userA.http("/me", {
      method: "PATCH",
      json: { photoKey: webpTicket.body.photoKey },
    });
    expect(patchA.status).toBe(200);
    expect(patchA.body.photoKey).toBe(webpTicket.body.photoKey);

    // Public GET /dev/objects/* serves the WebP image
    const getWebp = await fetch(`${base}/dev/objects/${webpTicket.body.photoKey}`);
    expect(getWebp.status).toBe(200);
    expect(getWebp.headers.get("content-type")).toBe("image/webp");
    expect(await getWebp.text()).toBe("simulated-webp-binary-content");

    // 3. Request JPEG upload (change photo)
    const jpegTicket = await userA.http("/me/photo-uploads", {
      method: "POST",
      json: { contentType: "image/jpeg", sizeBytes: 20_000 },
    });
    expect(jpegTicket.status).toBe(201);
    expect(jpegTicket.body.photoKey).toMatch(
      new RegExp(`^users/${userA.auth.user.userId}/photo/[0-9a-f-]{36}\\.jpg$`),
    );

    const jpegData = Buffer.from("simulated-jpeg-binary-content");
    const putJpegRes = await fetch(jpegTicket.body.uploadUrl, {
      method: "PUT",
      headers: jpegTicket.body.uploadHeaders,
      body: jpegData,
    });
    expect(putJpegRes.status).toBe(200);

    // Update to JPEG
    const patchJpeg = await userA.http("/me", {
      method: "PATCH",
      json: { photoKey: jpegTicket.body.photoKey },
    });
    expect(patchJpeg.status).toBe(200);
    expect(patchJpeg.body.photoKey).toBe(jpegTicket.body.photoKey);

    // Old WebP is deleted from storage
    const getOldWebp = await fetch(`${base}/dev/objects/${webpTicket.body.photoKey}`);
    expect(getOldWebp.status).toBe(404);

    // New JPEG is accessible
    const getJpeg = await fetch(`${base}/dev/objects/${jpegTicket.body.photoKey}`);
    expect(getJpeg.status).toBe(200);
    expect(getJpeg.headers.get("content-type")).toBe("image/jpeg");

    // 4. Remove photo: photoKey: null
    const removePhoto = await userA.http("/me", {
      method: "PATCH",
      json: { photoKey: null },
    });
    expect(removePhoto.status).toBe(200);
    expect(removePhoto.body.photoKey).toBeNull();

    // JPEG is now deleted from storage
    const getDeletedJpeg = await fetch(`${base}/dev/objects/${jpegTicket.body.photoKey}`);
    expect(getDeletedJpeg.status).toBe(404);
  });

  test("post photo upload, attach and read follow the post audience", async () => {
    const author = await login("post-photo-author@ex.vn");
    const stranger = await login("post-photo-stranger@ex.vn");

    const ticket = await author.http("/me/post-photo-uploads", {
      method: "POST",
      json: { contentType: "image/webp", sizeBytes: 10_000 },
    });
    expect(ticket.status).toBe(201);
    const key = ticket.body.photoKey as string;
    const put = await fetch(ticket.body.uploadUrl, {
      method: "PUT",
      headers: ticket.body.uploadHeaders,
      body: Buffer.from("post-photo-bytes"),
    });
    expect(put.status).toBe(200);
    expect((await fetch(`${base}/dev/objects/${key}`)).status).toBe(403);

    const readAs = (user: typeof author | null) =>
      fetch(`${base}/v1/photos/${key}`, {
        redirect: "manual",
        headers: user ? { Authorization: `Bearer ${user.http.state.accessToken}` } : {},
      });
    expect((await readAs(stranger)).status).toBe(404);

    const post = await author.http("/posts", {
      method: "POST",
      json: { text: "Ảnh", audience: "followers", photoKeys: [key] },
    });
    expect(post.status).toBe(201);
    expect(post.body.photoKeys).toEqual([key]);
    expect((await readAs(stranger)).status).toBe(404);
    expect((await readAs(null)).status).toBe(404);
    const own = await readAs(author);
    expect(own.status).toBe(302);
    expect(own.headers.get("cache-control")).toBe("private, max-age=1800");

    const opened = await author.http(`/posts/${post.body.postId}`, {
      method: "PATCH",
      json: { audience: "public" },
    });
    expect(opened.status).toBe(200);
    const anonymous = await readAs(null);
    expect(anonymous.status).toBe(302);
    const signed = await fetch(anonymous.headers.get("location") as string);
    expect(await signed.text()).toBe("post-photo-bytes");
  });

  test("dev/objects routes do NOT exist in production (returns 404)", async () => {
    const prodConfig: ApiConfig = {
      appEnv: "production",
      databaseUrl: "postgres://localhost:5432/postgres",
      port: 0,
      webOrigin: "https://xom.app",
      apiOrigin: "https://api.xom.app",
      worldUrl: "wss://world.xom.app/ws",
      version: "test",
      trustCfConnectingIp: false,
    };
    const prodApp = await createApp(prodConfig, deps);
    await prodApp.listen(0);
    const prodBase = `${await prodApp.getUrl()}`
      .replace("[::1]", "localhost")
      .replace("0.0.0.0", "localhost");

    try {
      const getRes = await fetch(`${prodBase}/dev/objects/users/test.webp`);
      expect(getRes.status).toBe(404);

      const putRes = await fetch(
        `${prodBase}/dev/objects/users/test.webp?expires=9999999999&maxBytes=1000&sig=abc`,
        {
          method: "PUT",
          headers: { "Content-Type": "image/webp" },
          body: Buffer.from("test"),
        },
      );
      expect(putRes.status).toBe(404);
    } finally {
      await prodApp.close();
    }
  });

  test("radio upload over HTTP requires rights and streams the confirmed file to members", async () => {
    const owner = await login("radio-owner@ex.vn");
    const member = await login("radio-member@ex.vn");
    const created = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "radio-space-test" },
      json: { name: "Radio", templateKey: "team_office", visibility: "public" },
    });
    expect(created.status).toBe(201);
    const spaceId = created.body.spaceId;
    const list = `/spaces/${spaceId}/radio-tracks`;
    const mp3 = new Uint8Array(417 * 500);
    for (let i = 0; i < 500; i++) mp3.set([0xff, 0xfb, 0x90, 0x00], i * 417);
    const json = { title: "Music", mimeType: "audio/mpeg", sizeBytes: mp3.length };
    const ticket = await owner.http(list, { method: "POST", json });
    expect(ticket.status).toBe(201);
    const { trackId, uploadHeaders, uploadUrl } = ticket.body;
    const path = `/radio-tracks/${trackId}`;
    expect((await fetch(uploadUrl, { method: "PUT", body: mp3, headers: uploadHeaders })).status).toBe(200);
    const confirm = (rightsConfirmed: boolean) =>
      owner.http(`${path}/complete`, { method: "POST", json: { rightsConfirmed } });
    expect((await confirm(false)).status).toBe(400);
    expect((await confirm(true)).status).toBe(200);
    expect((await member.http(list)).status).toBe(403);
    expect((await member.http(`/spaces/${spaceId}/members`, { method: "POST" })).status).toBe(201);
    expect((await member.http(list, { method: "POST", json })).status).toBe(403);
    expect((await member.http(list)).body.items).toHaveLength(2);
    const audio = await member.http(`${path}/stream`);
    expect(audio.status).toBe(200);
    const response = await fetch(audio.body.url, { headers: { Range: "bytes=0-3" } });
    expect(response.status).toBe(206);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(mp3.slice(0, 4));
    expect((await owner.http(path, { method: "DELETE" })).status).toBe(204);
    expect((await member.http(list)).body.items).toHaveLength(1);
  });

  test("radio audio requires signed reads and supports seeking", async () => {
    const store = deps.objectStore as DiskObjectStore;
    const key = "spaces/s-radio/radio/song.mp3";
    const bytes = Buffer.from("0123456789");
    store.saveObject(key, bytes, "audio/mpeg");
    store.saveObject(`radio-staging/${key}`, bytes, "audio/mpeg");
    try {
      for (const path of [key, `radio-staging/${key}`]) {
        expect((await fetch(`${base}/dev/objects/${path}`)).status).toBe(403);
      }
      const signed = await store.presignGet(key, {
        contentType: "audio/mpeg",
        contentDisposition: "inline",
        ttlSeconds: 3600,
      });
      const read = (range: string) => fetch(signed.url, { headers: { Range: range } });
      const partial = await read("bytes=3-5");
      expect(partial.status).toBe(206);
      expect(partial.headers.get("Content-Range")).toBe("bytes 3-5/10");
      expect(await partial.text()).toBe("345");
      expect((await read("bytes=10-")).status).toBe(416);
    } finally {
      await store.delete(key);
      await store.delete(`radio-staging/${key}`);
    }
  });

  test("dev/objects GET serves space files only through an unexpired signed url", async () => {
    const store = deps.objectStore as DiskObjectStore;
    const key = "spaces/s-signed/files/f-signed.pdf";
    store.saveObject(key, Buffer.from("%PDF-1.7 signed"), "application/pdf");

    const unsigned = await fetch(`${base}/dev/objects/${key}`);
    expect(unsigned.status).toBe(403);
    expect((await fetch(`${base}/dev/objects/spaces/s-signed//files/f-signed.pdf`)).status).not.toBe(200);

    const signed = await store.presignGet(key, {
      contentType: "application/pdf",
      contentDisposition: 'inline; filename="notes.pdf"',
      ttlSeconds: 300,
    });
    const ok = await fetch(signed.url);
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("application/pdf");
    expect(ok.headers.get("content-disposition")).toBe('inline; filename="notes.pdf"');
    expect(ok.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await ok.text()).toBe("%PDF-1.7 signed");

    const tampered = new URL(signed.url);
    tampered.searchParams.set("disposition", "inline");
    expect((await fetch(tampered)).status).toBe(403);

    const expired = await store.presignGet(key, {
      contentType: "application/pdf",
      contentDisposition: "inline",
      ttlSeconds: -1,
    });
    expect((await fetch(expired.url)).status).toBe(403);

    await store.delete(key);
  });

  test("spec 05 REST conventions: requestId, idempotency replay/conflict/parallel, rate limits, private space 404", async () => {
    const user = await login("conventions@ex.vn");

    // 1. requestId: Client custom header preserved, and error body includes it
    const customReqId = "custom-client-req-id-12345";
    const resWithCustomId = await user.http("/spaces", {
      method: "POST",
      headers: { "x-request-id": customReqId },
      json: {},
    });
    expect(resWithCustomId.status).toBe(400);
    expect(resWithCustomId.headers.get("x-request-id")).toBe(customReqId);
    expect(resWithCustomId.body.error.requestId).toBe(customReqId);

    // requestId: Generated if missing or invalid format
    const resWithInvalidId = await user.http("/spaces", {
      method: "POST",
      headers: { "x-request-id": "invalid@format!" },
      json: {},
    });
    expect(resWithInvalidId.status).toBe(400);
    const genId = resWithInvalidId.headers.get("x-request-id");
    expect(genId).toBeDefined();
    expect(genId).not.toBe("invalid@format!");
    expect(resWithInvalidId.body.error.requestId).toBe(genId);

    // 2. Idempotency-Key missing or short
    const missingKeyRes = await user.http("/spaces", {
      method: "POST",
      json: { name: "Xóm Thiếu Key", templateKey: "team_office" },
    });
    expect(missingKeyRes.status).toBe(400);
    expect(missingKeyRes.body.error.code).toBe("idempotency_key_missing");

    const shortKeyRes = await user.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "short" },
      json: { name: "Xóm Key Ngắn", templateKey: "team_office" },
    });
    expect(shortKeyRes.status).toBe(400);
    expect(shortKeyRes.body.error.code).toBe("idempotency_key_missing");

    // 3. Create space with valid Idempotency-Key
    (deps.rateLimiter as MemoryRateLimiter)?.clear();
    const idemKey = "test-idem-key-12345678";
    const createBody = { name: "Xóm Idem Chuẩn", templateKey: "team_office" };
    const res1 = await user.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": idemKey },
      json: createBody,
    });
    expect(res1.status).toBe(201);
    const spaceId = res1.body.spaceId;
    expect(spaceId).toBeDefined();

    // 4. Same key, same body: replays response with 201 and identical spaceId
    const resReplay = await user.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": idemKey },
      json: createBody,
    });
    expect(resReplay.status).toBe(201);
    expect(resReplay.body.spaceId).toBe(spaceId);

    // 5. Same key, different body: 409 idempotency_conflict
    const resConflict = await user.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": idemKey },
      json: { name: "Xóm Tên Khác", templateKey: "team_office" },
    });
    expect(resConflict.status).toBe(409);
    expect(resConflict.body.error.code).toBe("idempotency_conflict");

    // 6. Concurrent parallel requests with same key: both succeed with same spaceId
    const parallelUser = await login("parallel_user@ex.vn");
    const parallelKey = "test-idem-parallel-123456";
    const parallelBody = { name: "Xóm Song Song", templateKey: "team_office" };
    const [p1, p2] = await Promise.all([
      parallelUser.http("/spaces", {
        method: "POST",
        headers: { "Idempotency-Key": parallelKey },
        json: parallelBody,
      }),
      parallelUser.http("/spaces", {
        method: "POST",
        headers: { "Idempotency-Key": parallelKey },
        json: parallelBody,
      }),
    ]);
    expect(p1.status).toBe(201);
    expect(p2.status).toBe(201);
    expect(p1.body.spaceId).toBe(p2.body.spaceId);
    const parallelSpaces = (await deps.db.select().from(schema.spaces)).filter(
      (space) => space.createdBy === parallelUser.auth.user.userId,
    );
    expect(parallelSpaces).toHaveLength(1);

    // 7. Private space 404 for non-members
    const privateUser = await login("private_space_owner@ex.vn");
    const privateSpaceRes = await privateUser.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "test-idem-private-12345" },
      json: { name: "Xóm Kín", templateKey: "team_office" },
    });
    expect(privateSpaceRes.status).toBe(201);
    const privId = privateSpaceRes.body.spaceId;
    await privateUser.http(`/spaces/${privId}`, {
      method: "PATCH",
      json: { visibility: "private" },
    });

    const outsider = await login("outsider_rest@ex.vn");
    const outsiderMembers = await outsider.http(`/spaces/${privId}/members`);
    expect(outsiderMembers.status).toBe(404);
    expect(outsiderMembers.body.error.code).toBe("not_found");

    // 8. Rate limit headers (draft-11 structured fields)
    const meRes = await user.http("/me");
    expect(meRes.status).toBe(200);
    expect(meRes.headers.get("RateLimit-Policy")).toBe('"user";q=120;w=60');
    expect(meRes.headers.get("RateLimit")).toMatch(/^"user";r=\d+;t=\d+$/);
    expect(meRes.headers.get("Access-Control-Expose-Headers")).toContain("RateLimit-Policy");
    expect(meRes.headers.get("Access-Control-Expose-Headers")).toContain("x-request-id");

    // /health bypasses rate limiting
    const healthRes = await user.http("/health");
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get("RateLimit-Policy")).toBeNull();

    const rateLimitUser = await login("rate_limit_user@ex.vn");
    const firstCreateBody = { name: "Xóm 0", templateKey: "team_office" };
    let lastCreateRes = await rateLimitUser.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "rate-limit-space-0" },
      json: firstCreateBody,
    });
    expect(lastCreateRes.status).toBe(201);
    const firstSpaceId = lastCreateRes.body.spaceId;

    const replayBeforeLimit = await rateLimitUser.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "rate-limit-space-0" },
      json: firstCreateBody,
    });
    expect(replayBeforeLimit.status).toBe(201);

    for (let i = 1; i <= 4; i++) {
      const invalidCreateRes = await rateLimitUser.http("/spaces", {
        method: "POST",
        headers: { "Idempotency-Key": `rate-limit-space-${i}` },
        json: {},
      });
      expect(invalidCreateRes.status).toBe(400);
    }

    lastCreateRes = await rateLimitUser.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "rate-limit-space-over-limit" },
      json: { name: "Xóm vượt hạn", templateKey: "team_office" },
    });
    expect(lastCreateRes.status).toBe(429);
    expect(lastCreateRes.body.error.code).toBe("rate_limited");
    expect(lastCreateRes.body.error.retryAfterMs).toBeGreaterThan(0);
    expect(lastCreateRes.headers.get("Retry-After")).toBe(
      String(Math.max(1, Math.ceil(lastCreateRes.body.error.retryAfterMs / 1000))),
    );

    const replayAfterLimit = await rateLimitUser.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "rate-limit-space-0" },
      json: firstCreateBody,
    });
    expect(replayAfterLimit.status).toBe(201);
    expect(replayAfterLimit.body.spaceId).toBe(firstSpaceId);
  });

  test.each([
    ["a missing Idempotency-Key", undefined, 400, "idempotency_key_missing"],
    ["a short Idempotency-Key", "short", 400, "idempotency_key_missing"],
    ["the same key with another body", "reused-space-key", 409, "idempotency_conflict"],
  ])("POST /spaces counts %s as one of 5 per day", async (_name, key, status, code) => {
    const user = await login(`limit-${code}-${key ?? "none"}@ex.vn`);
    const create = (name: string, idempotencyKey: string | undefined) =>
      user.http("/spaces", {
        method: "POST",
        headers: idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {},
        json: { name, templateKey: "team_office" },
      });

    expect((await create("Xóm đầu", "reused-space-key")).status).toBe(201);
    const rejected = await create("Xóm khác", key);
    expect(rejected.status).toBe(status);
    expect(rejected.body.error.code).toBe(code);
    for (let i = 0; i < 3; i++) {
      expect((await create("Xóm thêm", `filler-space-key-${i}`)).status).toBe(201);
    }
    expect((await create("Xóm vượt hạn", "over-limit-space-key")).status).toBe(429);
  });

  test("idempotency completion failure rolls back the handler's database writes", async () => {
    const owner = await login("idempotency-rollback@ex.vn");
    const db = transactionAwareDb(deps.db);
    const spaceId = Bun.randomUUIDv7();
    const key = "handler-rollback-key";

    await expect(
      db.transaction(async (tx) => {
        await reserveIdempotency({
          db: tx,
          userId: owner.auth.user.userId,
          key,
          operationId: "createSpace",
          body: { name: "Xóm rollback", templateKey: "team_office" },
        });
        await db.insert(schema.spaces).values({
          id: spaceId,
          name: "Xóm rollback",
          templateKey: "team_office",
          createdBy: owner.auth.user.userId,
        });
        await completeIdempotency(tx, owner.auth.user.userId, key, 201, { invalidJson: 1n });
      }),
    ).rejects.toThrow();

    expect((await deps.db.select().from(schema.spaces)).some((space) => space.id === spaceId)).toBe(false);
    expect(
      (await deps.db.select().from(schema.idempotencyKeys)).some(
        (entry) => entry.userId === owner.auth.user.userId && entry.key === key,
      ),
    ).toBe(false);
  });
});

describe("GET /meetups/:meetupId/attendance", () => {
  test("returns the people who were there, to members only", async () => {
    const owner = await login("meetup-attendance@ex.vn");
    const stranger = await login("meetup-attendance-stranger@ex.vn");
    const space = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "meetup-attendance-space-key" },
      json: { name: "Meetup attendance", templateKey: "team_office" },
    });
    const startsAt = new Date(Date.now() + 60 * 60_000);
    const meetup = await owner.http(`/spaces/${space.body.spaceId}/meetups`, {
      method: "POST",
      headers: { "Idempotency-Key": "meetup-attendance-key-123456" },
      json: {
        title: "Attendance",
        kind: "meeting",
        startsAt: startsAt.toISOString(),
        endsAt: new Date(startsAt.getTime() + 60 * 60_000).toISOString(),
      },
    });
    const { meetupId, host } = meetup.body;
    await deps.db.insert(schema.meetupAttendance).values({
      meetupId,
      occurrenceStartsAt: startsAt,
      userId: host.userId,
      firstEnteredAt: startsAt,
      presentSeconds: 719,
      onTime: true,
    });

    const response = await owner.http(`/meetups/${meetupId}/attendance`);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      items: [{ user: host, firstSeenAt: startsAt.toISOString(), minutes: 11, onTime: true }],
    });
    expect((await stranger.http(`/meetups/${meetupId}/attendance`)).status).toBe(404);
  });
});

describe("POST /spaces/:spaceId/meetups", () => {
  test("replays the created meetup when the same Idempotency-Key is retried", async () => {
    const owner = await login("meetup-idempotency@ex.vn");
    const space = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "meetup-idem-space-key" },
      json: { name: "Meetup idempotency", templateKey: "team_office" },
    });
    expect(space.status).toBe(201);
    const spaceId: string = space.body.spaceId;
    const startsAt = new Date(Date.now() + 60 * 60_000);
    const body = {
      title: "Idempotent meetup",
      kind: "meeting",
      visibility: "members",
      zoneId: null,
      reserveZone: false,
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + 60 * 60_000).toISOString(),
    };
    const headers = { "Idempotency-Key": "meetup-retry-key-123456" };
    const first = await owner.http(`/spaces/${spaceId}/meetups`, { method: "POST", headers, json: body });
    const replay = await owner.http(`/spaces/${spaceId}/meetups`, { method: "POST", headers, json: body });

    expect(first.status).toBe(201);
    expect(replay.status).toBe(201);
    expect(replay.body).toEqual(first.body);
    expect(
      (await deps.db.select().from(schema.meetups)).filter((meetup) => meetup.spaceId === spaceId),
    ).toHaveLength(1);
  });

  test("PATCH and DELETE with ?occurrence= change one occurrence only", async () => {
    const owner = await login("meetup-occurrence@ex.vn");
    const space = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "meetup-occurrence-space" },
      json: { name: "Meetup occurrence", templateKey: "team_office" },
    });
    const { spaceId } = space.body;
    const startsAt = new Date(Date.now() + 60 * 60 * 1000);
    const created = await owner.http(`/spaces/${spaceId}/meetups`, {
      method: "POST",
      headers: { "Idempotency-Key": "meetup-occurrence-create" },
      json: {
        title: "Họp ngày",
        kind: "meeting",
        startsAt: startsAt.toISOString(),
        endsAt: new Date(startsAt.getTime() + 60 * 60 * 1000).toISOString(),
        rrule: "FREQ=DAILY;COUNT=3",
      },
    });
    expect(created.status).toBe(201);
    const path = `/meetups/${created.body.meetupId}`;
    const list = async () => {
      const to = new Date(startsAt.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();
      const { body } = await owner.http(`/spaces/${spaceId}/meetups?from=${startsAt.toISOString()}&to=${to}`);
      return body.items as { occurrence: string; title: string; cancelledAt: string | null }[];
    };
    const [, second, third] = await list();

    const edited = await owner.http(`${path}?occurrence=${second!.occurrence}`, {
      method: "PATCH",
      json: { title: "Họp riêng" },
    });
    expect([edited.status, edited.body.title, edited.body.occurrence]).toEqual([
      200,
      "Họp riêng",
      second!.occurrence,
    ]);
    const read = await owner.http(`${path}?occurrence=${second!.occurrence}`);
    expect([read.status, read.body.title, read.body.occurrence]).toEqual([
      200,
      "Họp riêng",
      second!.occurrence,
    ]);
    expect((await owner.http(path)).body.title).toBe("Họp ngày");
    const removed = await owner.http(`${path}?occurrence=${third!.occurrence}`, { method: "DELETE" });
    expect(removed.status).toBe(204);
    expect((await owner.http(`${path}?occurrence=hom-nay`, { method: "DELETE" })).status).toBe(400);
    expect((await list()).map((m) => [m.title, m.cancelledAt !== null])).toEqual([
      ["Họp ngày", false],
      ["Họp riêng", false],
      ["Họp ngày", true],
    ]);
  });

  test("rolls back the meetup and idempotency reservation when the handler fails", async () => {
    const owner = await login("meetup-idempotency-rollback@ex.vn");
    const space = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "meetup-rollback-space-key" },
      json: { name: "Meetup rollback", templateKey: "team_office" },
    });
    expect(space.status).toBe(201);
    const spaceId: string = space.body.spaceId;
    const key = "meetup-rollback-key-123456";
    const startsAt = new Date(Date.now() + 60 * 60_000);
    const body = {
      title: "Rollback meetup",
      kind: "meeting",
      visibility: "members",
      zoneId: null,
      reserveZone: false,
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + 60 * 60_000).toISOString(),
    };
    const publish = deps.eventBus.publish.bind(deps.eventBus);
    let responseStatus: number | undefined;
    try {
      deps.eventBus.publish = async (event, options) => {
        if (event.type === "meetup.created") throw new Error("event bus unavailable");
        await publish(event, options);
      };
      const response = await owner.http(`/spaces/${spaceId}/meetups`, {
        method: "POST",
        headers: { "Idempotency-Key": key },
        json: body,
      });
      responseStatus = response.status;
    } finally {
      deps.eventBus.publish = publish;
    }

    expect(responseStatus).toBe(500);
    expect(
      (await deps.db.select().from(schema.meetups)).filter((meetup) => meetup.spaceId === spaceId),
    ).toEqual([]);
    expect(
      (await deps.db.select().from(schema.idempotencyKeys)).filter(
        (entry) => entry.userId === owner.auth.user.userId && entry.key === key,
      ),
    ).toHaveLength(0);
  });
});

describe("POST /spaces/:spaceId/media-tokens", () => {
  test("201 for a space room, 403 outside a zone, refused for a stranger and without a token, 429 after 30 a minute", async () => {
    const owner = await login("media-owner@ex.vn");
    const created = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "media-space-0" },
      json: { name: "Xóm media", templateKey: "team_office" },
    });
    expect(created.status).toBe(201);
    const spaceId: string = created.body.spaceId;
    const path = `/spaces/${spaceId}/media-tokens`;

    const ok = await owner.http(path, { method: "POST", json: { mediaRoom: `space-${spaceId}` } });
    expect(ok.status).toBe(201);
    expect(ok.body.mediaRoom).toBe(`space-${spaceId}`);
    expect(ok.body.canPublish).toBe(true);
    expect(typeof ok.body.token).toBe("string");
    expect(new Date(ok.body.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(600 * 1000);
    expect(new Date(ok.body.expiresAt).getTime() - Date.now()).toBeGreaterThan(590 * 1000);

    const zone = (await deps.db.select().from(schema.zones)).find((z) => z.spaceId === spaceId);
    const outside = await owner.http(path, { method: "POST", json: { mediaRoom: `zone-${zone?.id}` } });
    expect(outside.status).toBe(403);
    expect(outside.body.error.code).toBe("forbidden");

    const wrongSpace = await owner.http(path, {
      method: "POST",
      json: { mediaRoom: "space-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f" },
    });
    expect(wrongSpace.status).toBe(400);
    expect(wrongSpace.body.error.code).toBe("validation_failed");

    const badRoom = await owner.http(path, { method: "POST", json: { mediaRoom: "lobby" } });
    expect(badRoom.status).toBe(400);

    const stranger = await login("media-stranger@ex.vn");
    const refused = await stranger.http(path, { method: "POST", json: { mediaRoom: `space-${spaceId}` } });
    expect([403, 404]).toContain(refused.status);

    const anonymous = await fetch(`${base}/v1${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mediaRoom: `space-${spaceId}` }),
    });
    expect(anonymous.status).toBe(401);

    let last = ok;
    for (let i = 0; i < 30; i++)
      last = await owner.http(path, { method: "POST", json: { mediaRoom: `space-${spaceId}` } });
    expect(last.status).toBe(429);
    expect(last.body.error.code).toBe("rate_limited");
  });
});

describe("PATCH /spaces/:spaceId/zones/:zoneId", () => {
  test("200 with the trimmed name, 400 for a bad name, 409 for a taken one, 401 without a token", async () => {
    const owner = await login("rename-owner@ex.vn");
    const space = await owner.http("/spaces", {
      method: "POST",
      json: { name: "Xóm đổi tên", templateKey: "team_office", visibility: "private" },
      headers: { "Idempotency-Key": "rename-zone-space-1" },
    });
    expect(space.status).toBe(201);
    const { spaceId } = space.body;
    const rows = await deps.db.select().from(schema.zones);
    const zone = rows.find((r) => r.spaceId === spaceId && r.zoneKey === "meeting-a");
    const path = `/spaces/${spaceId}/zones/${zone!.id}`;
    const patch = (json: unknown) => owner.http(path, { method: "PATCH", json });

    const ok = await patch({ name: "  Phòng đọc  " });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ zoneId: zone!.id, name: "Phòng đọc", mode: "talk", accessCount: 0 });
    for (const json of [{ name: "   " }, { name: "x".repeat(41) }, { mode: "quiet" }])
      expect((await patch(json)).status).toBe(400);
    const taken = await patch({ name: "phòng họp b" });
    expect([taken.status, taken.body.error.code]).toEqual([409, "conflict"]);
    const anonymous = await client()(path, { method: "PATCH", json: { name: "Khác" } });
    expect(anonymous.status).toBe(401);
  });
});

describe("POST /me/purchases", () => {
  test("F-ECO-07: buys a paid style with personal Xu, replays the same key, then the look accepts any colour of it", async () => {
    const { http, auth } = await login("wear-buyer@ex.vn");
    const userId = auth.user.userId as string;
    await deps.db
      .insert(schema.items)
      .values({ itemKey: "hair_10", kind: "wearable", layer: "hair", name: "Kiểu tóc 10", price: 30 })
      .onConflictDoNothing();
    await adjustWallet(deps, {
      owner: { userId },
      currency: "coin",
      delta: 40,
      idempotencyKey: `seed:${userId}`,
    });
    const look = (variant: string) => ({
      body: { itemKey: "body_01" },
      outfit: { itemKey: "outfit_01", variant: "01" },
      hair: { itemKey: "hair_10", variant },
    });
    const buy = (key?: string) =>
      http("/me/purchases", {
        method: "POST",
        json: { itemKey: "hair_10" },
        ...(key ? { headers: { "Idempotency-Key": key } } : {}),
      });

    expect((await http("/me/look", { method: "PUT", json: { look: look("03") } })).status).toBe(403);
    expect((await buy()).status).toBe(400);
    const first = await buy("wear-buy-0001");
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      itemKey: "hair_10",
      walletOwner: "user",
      price: 30,
      buyer: { userId },
    });
    const replay = await buy("wear-buy-0001");
    expect(replay.status).toBe(201);
    expect(replay.body).toEqual(first.body);
    const again = await buy("wear-buy-0002");
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("conflict");
    expect((await http("/me/wallets")).body).toMatchObject({ coins: 10 });
    for (const variant of ["01", "07"])
      expect((await http("/me/look", { method: "PUT", json: { look: look(variant) } })).status).toBe(200);
    expect(
      (await http("/me/purchases", { method: "POST", json: { itemKey: "hair_10" }, bearer: false })).status,
    ).toBe(401);
  });
});

describe("PUT /me/look", () => {
  test("200 with the saved look, 400 for an unknown item, 401 without a token", async () => {
    const { http } = await login("look-owner@ex.vn");
    const look = {
      body: { itemKey: "body_03" },
      outfit: { itemKey: "outfit_01", variant: "05" },
      hair: null,
    };
    const put = (json: unknown) => http("/me/look", { method: "PUT", json });

    const ok = await put({ look });
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ look, needsOnboarding: false });
    const bad = await put({ look: { ...look, body: { itemKey: "body_99" } } });
    expect([bad.status, bad.body.error.code]).toEqual([400, "validation_failed"]);
    expect((await http("/me")).body.look).toEqual(look);
    const anonymous = await client()("/me/look", { method: "PUT", json: { look } });
    expect(anonymous.status).toBe(401);
  });
});

describe("space fund and contributions (F-ECO-03, F-ECO-06)", () => {
  async function createFundWithMembers(name: string, ownerCoins: number, memberCoins: number) {
    const owner = await login(`${name}-owner@ex.vn`);
    const member = await login(`${name}-member@ex.vn`);
    const created = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": `${name}-space` },
      json: { name: "Fund Contributions", templateKey: "team_office", visibility: "public" },
    });
    expect(created.status).toBe(201);
    const spaceId = created.body.spaceId as string;
    const joined = await member.http(`/spaces/${spaceId}/members`, { method: "POST" });
    expect([joined.status, joined.body.role]).toEqual([201, "member"]);
    for (const [actor, delta] of [
      [owner, ownerCoins],
      [member, memberCoins],
    ] as const) {
      await adjustWallet(deps, {
        owner: { userId: actor.auth.user.userId },
        currency: "coin",
        delta,
        idempotencyKey: `${name}-seed-${actor.auth.user.userId}`,
      });
    }
    return { owner, member, spaceId };
  }

  test("getFund, listFundLedger and contributeToFund enforce permissions, idempotency and balance", async () => {
    const owner = await login("fund-http-owner@ex.vn");
    const guest = await login("fund-http-guest@ex.vn");
    const outsider = await login("fund-http-outsider@ex.vn");
    const created = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "fund-http-space-1" },
      json: { name: "Xóm Quỹ", templateKey: "team_office", visibility: "private" },
    });
    expect(created.status).toBe(201);
    const { spaceId } = created.body;
    await deps.db
      .insert(schema.spaceMembers)
      .values({ spaceId, userId: guest.auth.user.userId, role: "guest" });
    await adjustWallet(deps, {
      owner: { userId: owner.auth.user.userId },
      currency: "coin",
      delta: 200,
      idempotencyKey: `fund-http-seed-${owner.auth.user.userId}`,
    });

    expect((await client()(`/spaces/${spaceId}/fund`)).status).toBe(401);
    expect((await outsider.http(`/spaces/${spaceId}/fund`)).status).toBe(404);
    const guestFund = await guest.http(`/spaces/${spaceId}/fund`);
    expect(guestFund.status).toBe(200);
    expect(guestFund.body).toEqual({ balance: 0, totalContributed: 0, spaceLevel: 1, nextLevelAt: 1500 });

    const missingKey = await owner.http(`/spaces/${spaceId}/fund/contributions`, {
      method: "POST",
      json: { amount: 50 },
    });
    expect([missingKey.status, missingKey.body.error.code]).toEqual([400, "idempotency_key_missing"]);

    const [c1, c2] = await Promise.all([
      owner.http(`/spaces/${spaceId}/fund/contributions`, {
        method: "POST",
        headers: { "Idempotency-Key": "fund-http-contrib-1" },
        json: { amount: 120 },
      }),
      owner.http(`/spaces/${spaceId}/fund/contributions`, {
        method: "POST",
        headers: { "Idempotency-Key": "fund-http-contrib-1" },
        json: { amount: 120 },
      }),
    ]);
    expect(c1.status).toBe(201);
    expect(c2.status).toBe(201);
    expect(c1.body).toEqual({ balance: 120, totalContributed: 120, spaceLevel: 1, nextLevelAt: 1500 });
    expect(c2.body).toEqual(c1.body);

    const conflict = await owner.http(`/spaces/${spaceId}/fund/contributions`, {
      method: "POST",
      headers: { "Idempotency-Key": "fund-http-contrib-1" },
      json: { amount: 10 },
    });
    expect([conflict.status, conflict.body.error.code]).toEqual([409, "idempotency_conflict"]);

    const overdraw = await owner.http(`/spaces/${spaceId}/fund/contributions`, {
      method: "POST",
      headers: { "Idempotency-Key": "fund-http-contrib-2" },
      json: { amount: 100 },
    });
    expect([overdraw.status, overdraw.body.error.code]).toEqual([409, "insufficient_funds"]);

    const guestContrib = await guest.http(`/spaces/${spaceId}/fund/contributions`, {
      method: "POST",
      headers: { "Idempotency-Key": "fund-http-guest-1" },
      json: { amount: 10 },
    });
    expect([guestContrib.status, guestContrib.body.error.code]).toEqual([403, "forbidden"]);
    const outsiderContrib = await outsider.http(`/spaces/${spaceId}/fund/contributions`, {
      method: "POST",
      headers: { "Idempotency-Key": "fund-http-outsider-1" },
      json: { amount: 10 },
    });
    expect([outsiderContrib.status, outsiderContrib.body.error.code]).toEqual([404, "not_found"]);

    const guestLedger = await guest.http(`/spaces/${spaceId}/ledger`);
    expect([guestLedger.status, guestLedger.body.error.code]).toEqual([403, "forbidden"]);
    expect((await outsider.http(`/spaces/${spaceId}/ledger`)).status).toBe(404);

    const ledger = await owner.http(`/spaces/${spaceId}/ledger`);
    expect(ledger.status).toBe(200);
    expect(ledger.body.items).toHaveLength(1);
    expect(ledger.body.items[0]).toMatchObject({
      owner: "space",
      ownerId: spaceId,
      currency: "coin",
      delta: 120,
      balanceAfter: 120,
      reason: "fund_contribution",
      actor: { userId: owner.auth.user.userId },
      ref: { kind: "space", id: spaceId },
    });
    expect(Date.parse(ledger.body.items[0].createdAt)).not.toBeNaN();
    const personalLedger = await owner.http("/me/ledger?currency=coin");
    expect(personalLedger.status).toBe(200);
    expect(personalLedger.body.items).toHaveLength(2);
    expect(personalLedger.body.items[0]).toMatchObject({
      delta: -120,
      balanceAfter: 80,
      reason: "fund_contribution",
      ref: { kind: "space", id: spaceId },
    });
  });

  test.each(["public", "unlisted"] as const)(
    "fund routes return 404 to a non-member of a %s space",
    async (visibility) => {
      const owner = await login(`fund-${visibility}-owner@ex.vn`);
      const outsider = await login(`fund-${visibility}-outsider@ex.vn`);
      const created = await owner.http("/spaces", {
        method: "POST",
        headers: { "Idempotency-Key": `fund-${visibility}-space` },
        json: { name: "Fund Access", templateKey: "team_office", visibility },
      });
      expect(created.status).toBe(201);
      const { spaceId } = created.body;

      const responses = await Promise.all([
        outsider.http(`/spaces/${spaceId}/fund`),
        outsider.http(`/spaces/${spaceId}/ledger`),
        outsider.http(`/spaces/${spaceId}/fund/contributions`, {
          method: "POST",
          headers: { "Idempotency-Key": `fund-${visibility}-contribution` },
          json: { amount: 1 },
        }),
      ]);
      for (const response of responses) {
        expect([response.status, response.body.error.code]).toEqual([404, "not_found"]);
      }
    },
  );

  test("accepts positive safe integers and scopes contribution keys to each user", async () => {
    const amount = 100_001;
    const { owner, member, spaceId } = await createFundWithMembers("fund-input", amount, 1);
    const key = "fund-input-contribution";
    const contribute = (http: typeof owner.http, amount: number, idempotencyKey = key) =>
      http(`/spaces/${spaceId}/fund/contributions`, {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        json: { amount },
      });
    for (const [index, invalidAmount] of [-1, 0, 1.5, Number.MAX_SAFE_INTEGER + 1].entries()) {
      const invalid = await contribute(owner.http, invalidAmount, `${key}-${index}`);
      expect([invalid.status, invalid.body.error.code]).toEqual([400, "validation_failed"]);
    }

    const ownerContribution = await contribute(owner.http, amount);
    expect([ownerContribution.status, ownerContribution.body]).toEqual([
      201,
      { balance: amount, totalContributed: amount, spaceLevel: 4, nextLevelAt: null },
    ]);
    const memberContribution = await contribute(member.http, 1);
    expect([memberContribution.status, memberContribution.body]).toEqual([
      201,
      { balance: amount + 1, totalContributed: amount + 1, spaceLevel: 4, nextLevelAt: null },
    ]);
    const replay = await contribute(owner.http, amount);
    expect([replay.status, replay.body]).toEqual([201, ownerContribution.body]);
    expect((await owner.http("/me/wallets")).body.coins).toBe(0);
    expect((await member.http("/me/wallets")).body.coins).toBe(0);

    const fund = await member.http(`/spaces/${spaceId}/fund`);
    expect([fund.status, fund.body]).toEqual([200, memberContribution.body]);
    const ledger = await member.http(`/spaces/${spaceId}/ledger`);
    expect(ledger.status).toBe(200);
    expect(ledger.body.items).toHaveLength(2);
    expect(ledger.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          delta: amount,
          actor: expect.objectContaining({ userId: owner.auth.user.userId }),
        }),
        expect.objectContaining({
          delta: 1,
          actor: expect.objectContaining({ userId: member.auth.user.userId }),
        }),
      ]),
    );

    expect((await member.http(`/spaces/${spaceId}/members/me`, { method: "DELETE" })).status).toBe(204);
    for (const path of ["fund", "ledger"]) {
      const response = await member.http(`/spaces/${spaceId}/${path}`);
      expect([response.status, response.body.error.code]).toEqual([404, "not_found"]);
    }
  });

  test("rejects overflowing fund balances without debiting the contributing member", async () => {
    const amount = Number.MAX_SAFE_INTEGER;
    const { owner, member, spaceId } = await createFundWithMembers("fund-overflow", amount, 1);
    const path = `/spaces/${spaceId}/fund/contributions`;
    const first = await owner.http(path, {
      method: "POST",
      headers: { "Idempotency-Key": "fund-overflow-first" },
      json: { amount },
    });
    expect([first.status, first.body]).toEqual([
      201,
      { balance: amount, totalContributed: amount, spaceLevel: 4, nextLevelAt: null },
    ]);

    const overflow = await member.http(path, {
      method: "POST",
      headers: { "Idempotency-Key": "fund-overflow-second" },
      json: { amount: 1 },
    });
    expect([overflow.status, overflow.body.error.code]).toEqual([400, "validation_failed"]);
    expect((await member.http("/me/wallets")).body.coins).toBe(1);
    expect((await owner.http(`/spaces/${spaceId}/fund`)).body).toEqual(first.body);
    const ledger = await owner.http(`/spaces/${spaceId}/ledger`);
    expect(ledger.status).toBe(200);
    expect(ledger.body.items).toHaveLength(1);
    expect(ledger.body.items[0]).toMatchObject({ delta: amount, balanceAfter: amount });
  });

  test("contribution keys identify one space and amount before and after receipt expiry", async () => {
    const { http, auth } = await login("fund-replay-owner@ex.vn");
    const createSpace = async (name: string, key: string) => {
      const response = await http("/spaces", {
        method: "POST",
        headers: { "Idempotency-Key": key },
        json: { name, templateKey: "team_office", visibility: "private" },
      });
      expect(response.status).toBe(201);
      return response.body.spaceId as string;
    };
    const firstSpace = await createSpace("First Fund", "fund-replay-space-1");
    const secondSpace = await createSpace("Second Fund", "fund-replay-space-2");
    const key = "fund-replay-contribution-1";
    const contribute = (spaceId: string, amount: number, idempotencyKey = key) =>
      http(`/spaces/${spaceId}/fund/contributions`, {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
        json: { amount },
      });
    await adjustWallet(deps, {
      owner: { userId: auth.user.userId },
      currency: "coin",
      delta: 6000,
      idempotencyKey: `fund-replay-seed-${auth.user.userId}`,
    });

    const lockedSlug = await http(`/spaces/${firstSpace}`, {
      method: "PATCH",
      json: { slug: "first-fund" },
    });
    expect([lockedSlug.status, lockedSlug.body.error.code]).toEqual([403, "level_required"]);
    const first = await contribute(firstSpace, 1500);
    expect(first.status).toBe(201);
    expect(first.body).toEqual({ balance: 1500, totalContributed: 1500, spaceLevel: 2, nextLevelAt: 5000 });
    const second = await contribute(firstSpace, 3500, "fund-replay-contribution-2");
    expect(second.status).toBe(201);
    expect(second.body).toEqual({
      balance: 5000,
      totalContributed: 5000,
      spaceLevel: 3,
      nextLevelAt: 12_000,
    });
    const retainedReplay = await contribute(firstSpace.toUpperCase(), 1500);
    expect([retainedReplay.status, retainedReplay.body]).toEqual([201, first.body]);

    const crossSpace = await contribute(secondSpace, 1500);
    expect([crossSpace.status, crossSpace.body.error.code]).toEqual([409, "idempotency_conflict"]);

    const sql = new SQL(ADMIN.replace(/\/[^/]*$/, `/${DB}`), { max: 1 });
    try {
      await sql`
        UPDATE idempotency_keys
        SET created_at = created_at - interval '25 hours'
        WHERE user_id = ${auth.user.userId} AND key = ${key}
      `;
      expect(await deleteExpiredIdempotencyKeys(deps)).toBe(1);
    } finally {
      await sql.close();
    }

    const lateCrossSpace = await contribute(secondSpace, 1500);
    expect([lateCrossSpace.status, lateCrossSpace.body.error.code]).toEqual([409, "idempotency_conflict"]);
    const lateConflict = await contribute(firstSpace, 1501);
    expect([lateConflict.status, lateConflict.body.error.code]).toEqual([409, "idempotency_conflict"]);
    const lateReplay = await contribute(firstSpace, 1500);
    expect([lateReplay.status, lateReplay.body]).toEqual([201, second.body]);

    expect((await http(`/spaces/${firstSpace}/fund`)).body).toEqual(second.body);
    expect((await http(`/spaces/${firstSpace}`)).body.spaceLevel).toBe(3);
    const unlockedSlug = await http(`/spaces/${firstSpace.toUpperCase()}`, {
      method: "PATCH",
      json: { slug: "first-fund" },
    });
    expect([unlockedSlug.status, unlockedSlug.body.slug]).toEqual([200, "first-fund"]);
    expect((await http(`/spaces/${secondSpace}/fund`)).body).toEqual({
      balance: 0,
      totalContributed: 0,
      spaceLevel: 1,
      nextLevelAt: 1500,
    });
    expect((await http("/me/wallets")).body.coins).toBe(1000);
    expect((await http(`/spaces/${firstSpace}/ledger`)).body.items).toHaveLength(2);
  });
});

describe("loadConfig fails closed", () => {
  const ok = {
    DATABASE_URL: "postgres://x/y",
    WEB_ORIGIN: "https://xom.app",
    API_ORIGIN: "https://api.xom.app",
    WORLD_URL: "wss://world.xom.app/ws",
  };
  test("defaults to production rules", () => {
    expect(loadConfig(ok).appEnv).toBe("production");
    expect(loadConfig(ok).trustCfConnectingIp).toBe(false);
    expect(() => loadConfig({ ...ok, WEB_ORIGIN: "http://xom.app" })).toThrow("https");
    expect(() => loadConfig({ ...ok, WORLD_URL: "ws://w/ws" })).toThrow("wss");
    expect(() => loadConfig({ ...ok, API_ORIGIN: "http://api.xom.app" })).toThrow("https");
    expect(() => loadConfig({ ...ok, API_ORIGIN: undefined })).toThrow("API_ORIGIN is required");
    expect(
      loadConfig({
        ...ok,
        APP_ENV: "dev",
        WEB_ORIGIN: "http://localhost:3000",
        WORLD_URL: "ws://localhost:3002/ws",
      }).appEnv,
    ).toBe("dev");
    expect(loadConfig({ ...ok, TRUST_CF_CONNECTING_IP: "true" }).trustCfConnectingIp).toBe(true);
    expect(() => loadConfig({ ...ok, TRUST_CF_CONNECTING_IP: "yes" })).toThrow(
      "TRUST_CF_CONNECTING_IP must be true or false",
    );
  });
  test("rejects wildcard or sloppy origins and missing vars", () => {
    expect(() => loadConfig({ ...ok, WEB_ORIGIN: "*" })).toThrow();
    expect(() => loadConfig({ ...ok, WEB_ORIGIN: "https://*.xom.app" })).toThrow("wildcard");
    expect(() => loadConfig({ ...ok, WEB_ORIGIN: "https://xom.app/" })).toThrow();
    expect(() => loadConfig({ ...ok, DATABASE_URL: undefined })).toThrow("DATABASE_URL");
    expect(() => loadConfig({ ...ok, WEB_ORIGIN: undefined })).toThrow("WEB_ORIGIN");
  });

  test("CF-Connecting-IP is ignored unless explicitly trusted", () => {
    const req = {
      header: (name: string) => (name === "cf-connecting-ip" ? "198.51.100.10" : undefined),
      ip: "10.0.0.5",
      socket: { remoteAddress: "127.0.0.1" },
    } as Parameters<typeof getClientIp>[0];
    expect(getClientIp(req, false)).toBe("10.0.0.5");
    expect(getClientIp(req, true)).toBe("198.51.100.10");
  });

  test("F-ECO-01: wallets and ledger are private, newest first, paged with a signed cursor", async () => {
    const anonymous = client();
    expect((await anonymous("/me/wallets")).status).toBe(401);
    expect((await anonymous("/me/ledger")).status).toBe(401);
    const me = await login("wallet-me@ex.vn");
    const other = await login("wallet-other@ex.vn");
    const empty = await me.http("/me/wallets");
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual({ coins: 0, xp: 0, userLevel: 1, nextLevelXp: 100, todayEarnedCoins: 0 });
    for (const [who, coins] of [
      [me, 5],
      [me, 6],
      [me, 7],
      [other, 99],
    ] as const) {
      await grantReward(deps, {
        userId: who.auth.user.userId,
        spaceId: null,
        reason: "gathering",
        coins,
        xp: coins,
        idempotencyKey: `wallet-test:${Bun.randomUUIDv7()}`,
      });
    }
    const wallets = await me.http("/me/wallets");
    expect(wallets.body).toMatchObject({ coins: 18, xp: 18, userLevel: 1, todayEarnedCoins: 18 });
    const first = await me.http("/me/ledger?currency=coin&limit=2");
    expect(first.status).toBe(200);
    expect(first.body.items.map((e: { delta: number }) => e.delta)).toEqual([7, 6]);
    expect(first.body.nextCursor).toBeTruthy();
    const second = await me.http(
      `/me/ledger?currency=coin&limit=2&cursor=${encodeURIComponent(first.body.nextCursor)}`,
    );
    expect(second.body.items.map((e: { delta: number }) => e.delta)).toEqual([5]);
    expect(second.body.nextCursor).toBeNull();
    const all = await me.http("/me/ledger");
    expect(all.body.items).toHaveLength(6);
    expect(all.body.items.every((e: { ownerId: string }) => e.ownerId === me.auth.user.userId)).toBe(true);
    const forged = await me.http(`/me/ledger?cursor=${encodeURIComponent(`${first.body.nextCursor}x`)}`);
    expect(forged.status).toBe(400);
    expect((await me.http("/me/ledger?cursor=garbage")).status).toBe(400);
    const stolen = await other.http(`/me/ledger?cursor=${encodeURIComponent(first.body.nextCursor)}`);
    expect(stolen.status).toBe(200);
    expect(stolen.body.items.every((e: { ownerId: string }) => e.ownerId === other.auth.user.userId)).toBe(
      true,
    );
  });

  test("F-ECO-07: /me/items needs a session and lists only the caller's items", async () => {
    expect((await client()("/me/items")).status).toBe(401);
    const me = await login("items-me@ex.vn");
    const other = await login("items-other@ex.vn");
    expect((await me.http("/me/items")).body).toEqual({ items: [] });
    await deps.db
      .insert(schema.items)
      .values({ itemKey: "hair_26", kind: "wearable", layer: "hair", name: "Kiểu tóc", price: 50 })
      .onConflictDoNothing();
    await deps.db.insert(schema.userItems).values({ userId: me.auth.user.userId, itemKey: "hair_26" });
    const mine = await me.http("/me/items");
    expect(mine.status).toBe(200);
    expect(mine.body.items).toEqual([
      { userItemId: expect.any(String), itemKey: "hair_26", acquiredAt: expect.any(String) },
    ]);
    expect((await other.http("/me/items")).body).toEqual({ items: [] });
  });

  test("rate limit keys never carry a raw email or feed token", () => {
    const req = {
      body: { email: " Lan@Example.vn " },
      params: { feedToken: "feed-secret-token" },
      query: {},
    } as unknown as Parameters<typeof subjectFor>[1];
    const email = subjectFor("email", req, null, "10.0.0.5");
    const token = subjectFor("token", req, null, "10.0.0.5");
    expect(email).toBe(`email:${digestSubject("lan@example.vn")}`);
    expect(token).toBe(`token:${digestSubject("feed-secret-token")}`);
    expect(email).not.toContain("lan@example.vn");
    expect(token).not.toContain("feed-secret-token");
    expect(digestSubject("a")).not.toBe(digestSubject("b"));
  });
});

describe("profile tabs", () => {
  test("only current public memberships appear, ordered by join date and space ID", async () => {
    const member = await login("profile-member@ex.vn");
    const owner = await login("profile-owner@ex.vn");
    const userId: string = member.auth.user.userId;
    const createdBy: string = owner.auth.user.userId;
    const path = `/users/${userId}/spaces`;
    const joined = new Date("2026-10-17T08:30:00Z");
    const earlier = new Date("2026-10-16T08:30:00Z");
    const ids = Array.from({ length: 21 }, () => Bun.randomUUIDv7()).sort();
    const visible = [ids[0]!, ...ids.slice(1).reverse()].map((spaceId, index) => ({
      spaceId,
      name: `Space ${index}`,
      photoKey: index === 0 ? `spaces/${spaceId}/photo/${Bun.randomUUIDv7()}.webp` : null,
    }));
    const privateId = Bun.randomUUIDv7();
    const unlistedId = Bun.randomUUIDv7();
    const deletedId = Bun.randomUUIDv7();
    const bannedId = Bun.randomUUIDv7();
    const defaults = { createdBy, templateKey: "team_office" };
    await deps.db.transaction(async (tx) => {
      const spaces = await tx
        .insert(schema.spaces)
        .values([
          ...visible.map(({ spaceId, name, photoKey }, index) => ({
            ...defaults,
            id: spaceId,
            name,
            photoKey,
            visibility: "public" as const,
          })),
          { ...defaults, id: privateId, name: "Private", visibility: "private" },
          { ...defaults, id: unlistedId, name: "Unlisted", visibility: "unlisted" },
          { ...defaults, id: deletedId, name: "Deleted", visibility: "public", deletedAt: joined },
          { ...defaults, id: bannedId, name: "Banned", visibility: "public" },
          { ...defaults, name: "Owner only", visibility: "public" },
        ])
        .returning({ spaceId: schema.spaces.id });
      await tx.insert(schema.spaceMembers).values([
        ...spaces.map(({ spaceId }) => ({ spaceId, userId: createdBy, role: "owner" as const })),
        ...visible.map(({ spaceId }, index) => ({
          spaceId,
          userId,
          createdAt: index === 0 ? joined : earlier,
        })),
        { spaceId: privateId, userId },
        { spaceId: unlistedId, userId },
        { spaceId: deletedId, userId },
        { spaceId: bannedId, userId },
      ]);
      await tx.insert(schema.spaceBans).values({ spaceId: bannedId, userId, bannedBy: createdBy });
    });
    for (const http of [client(), member.http, owner.http]) {
      const response = await http(`${path}?limit=100`);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ items: visible, nextCursor: null });
      expect(ListUserSpacesResponse.parse(response.body)).toEqual(response.body);
    }
    const http = client();
    const first = await http(path);
    expect(first.body.items).toEqual(visible.slice(0, 20));
    expect(first.body.nextCursor).toBeString();
    const cursor = encodeURIComponent(first.body.nextCursor);
    const last = await http(`${path}?limit=1&cursor=${cursor}`);
    expect(last.body).toEqual({ items: visible.slice(20), nextCursor: null });
    for (const query of ["limit=0", "limit=101", "cursor=invalid", `cursor=${cursor}x`]) {
      const invalid = await http(`${path}?${query}`);
      expect(invalid.status).toBe(400);
      expect(invalid.body.error.code).toBe("validation_failed");
    }
  });

  test("the public collection exposes only the target user's owned wearable keys", async () => {
    const target = await login("profile-items@ex.vn");
    const viewer = await login("profile-viewer@ex.vn");
    const userId: string = target.auth.user.userId;
    await deps.db.insert(schema.items).values([
      { itemKey: "profile_hair", name: "Hair", kind: "wearable", layer: "hair" },
      { itemKey: "profile_outfit", name: "Outfit", kind: "wearable", layer: "outfit" },
      { itemKey: "profile_chair", name: "Chair", kind: "furniture", footprintW: 1, footprintH: 1 },
    ]);
    await deps.db.insert(schema.userItems).values([
      { userId, itemKey: "profile_hair" },
      { userId, itemKey: "profile_chair" },
      { userId: viewer.auth.user.userId, itemKey: "profile_outfit" },
    ]);
    for (const http of [client(), target.http, viewer.http]) {
      const response = await http(`/users/${userId}/items`);
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ items: [{ itemKey: "profile_hair" }] });
      expect(ListUserItemsResponse.parse(response.body)).toEqual(response.body);
    }
  });

  test("empty tabs accept anonymous requests and reject invalid credentials and user IDs", async () => {
    const target = await login("profile-empty@ex.vn");
    const http = client();
    for (const tab of ["spaces", "items"]) {
      const path = `/users/${target.auth.user.userId}/${tab}`;
      const empty = await http(path);
      expect(empty.status).toBe(200);
      expect(empty.body).toEqual(tab === "spaces" ? { items: [], nextCursor: null } : { items: [] });
      const unauthorized = await http(path, { headers: { authorization: "Bearer garbage" } });
      expect(unauthorized.status).toBe(401);
      expect(unauthorized.body.error.code).toBe("unauthenticated");
      const invalid = await http(`/users/not-an-id/${tab}`);
      expect(invalid.status).toBe(400);
      expect(invalid.body.error.code).toBe("validation_failed");
    }
  });

  test("both tabs return not_found for unknown, deleted and pending deletion profiles", async () => {
    const hidden = await deps.db
      .insert(schema.users)
      .values([
        { handle: "profile_deleted", displayName: "Deleted", deletedAt: new Date() },
        {
          handle: "profile_pending",
          displayName: "Pending",
          email: "profile-pending@ex.vn",
          deletionRequestedAt: new Date(),
        },
      ])
      .returning({ id: schema.users.id });
    const http = client();
    for (const { id } of [...hidden, { id: Bun.randomUUIDv7() }]) {
      for (const tab of ["spaces", "items"]) {
        const response = await http(`/users/${id}/${tab}`);
        expect(response.status).toBe(404);
        expect(response.body.error.code).toBe("not_found");
      }
    }
  });
});

describe("whiteboard pages", () => {
  test("the six endpoints and the open call answer with the documented status and shape", async () => {
    const gateway = deps.collab as FakeCollabGateway;
    const owner = await login("pages-owner@ex.vn");
    const guest = await login("pages-guest@ex.vn");
    const created = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "pages-space-0001" },
      json: { name: "Xóm trang", templateKey: "team_office", visibility: "public" },
    });
    expect(created.status).toBe(201);
    const spaceId: string = created.body.spaceId;
    await deps.db.insert(schema.spaceMembers).values({
      spaceId,
      userId: guest.auth.user.userId,
      role: "guest",
    });
    const boards = (await deps.db.select().from(schema.spaceItems)).filter(
      (item) => item.spaceId === spaceId && item.itemKey === "whiteboard",
    );
    const [first, second] = boards.map((board) => board.id) as [string, string];

    const page = await owner.http(`/spaces/${spaceId}/board-pages`, {
      method: "POST",
      json: { name: "Ý tưởng" },
    });
    expect(page.status).toBe(201);
    expect(page.body).toMatchObject({ name: "Ý tưởng", shownOn: null, inUse: false });
    const pageId: string = page.body.id;
    expect(
      (await owner.http(`/spaces/${spaceId}/board-pages`, { method: "POST", json: { name: "" } })).status,
    ).toBe(400);

    const renamed = await owner.http(`/board-pages/${pageId}`, {
      method: "PATCH",
      json: { name: "Kế hoạch" },
    });
    expect(renamed.status).toBe(200);
    expect(renamed.body.name).toBe("Kế hoạch");

    const shown = await owner.http(`/space-items/${first}/board-page`, {
      method: "PUT",
      json: { boardPageId: pageId },
    });
    expect(shown.status).toBe(200);
    expect(shown.body).toMatchObject({ spaceItemId: first, function: "whiteboard" });
    const listed = await guest.http(`/spaces/${spaceId}/board-pages`);
    expect(listed.status).toBe(200);
    expect(listed.body.items).toHaveLength(1);
    expect(listed.body.items[0].shownOn.spaceItemId).toBe(first);

    gateway.setConnections(pageId, 1);
    const busy = await owner.http(`/space-items/${second}/board-page`, {
      method: "PUT",
      json: { boardPageId: pageId },
    });
    expect(busy.status).toBe(409);
    expect(busy.body.error.code).toBe("conflict");
    expect((await owner.http(`/board-pages/${pageId}`, { method: "DELETE" })).status).toBe(409);

    const copy = await owner.http(`/board-pages/${pageId}/duplicate`, { method: "POST" });
    expect(copy.status).toBe(201);
    expect(copy.body.name).toBe("Kế hoạch (bản sao)");

    const opened = await owner.http(`/space-items/${second}/board-page/open`, { method: "POST" });
    expect(opened.status).toBe(200);
    expect(opened.body.page.shownOn.spaceItemId).toBe(second);

    expect((await guest.http(`/space-items/${second}/board-page/open`, { method: "POST" })).status).toBe(200);
    for (const [path, method, json] of [
      [`/spaces/${spaceId}/board-pages`, "POST", { name: "x" }],
      [`/board-pages/${pageId}`, "PATCH", { name: "x" }],
      [`/board-pages/${pageId}`, "DELETE", undefined],
      [`/board-pages/${pageId}/duplicate`, "POST", undefined],
      [`/space-items/${first}/board-page`, "PUT", { boardPageId: pageId }],
    ] as const) {
      const res = await guest.http(path, { method, ...(json ? { json } : {}) });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("forbidden");
    }

    gateway.setConnections(pageId, 0);
    expect((await owner.http(`/board-pages/${pageId}`, { method: "DELETE" })).status).toBe(204);
    gateway.setConnections(pageId, 0);
  });
});

async function recordingFixture(email: string) {
  const owner = await login(email);
  const created = await owner.http("/spaces", {
    method: "POST",
    headers: { "Idempotency-Key": Bun.randomUUIDv7() },
    json: { name: "Meeting", templateKey: "team_office", visibility: "private" },
  });
  expect(created.status).toBe(201);
  const spaceId = created.body.spaceId as string;
  const zoneId = (await owner.http(`/spaces/${spaceId}/zones`)).body.items[0].zoneId as string;
  const spaceItemId = Bun.randomUUIDv7();
  await deps.db
    .insert(schema.items)
    .values({
      itemKey: "recorder",
      kind: "furniture",
      function: "recorder",
      name: "Recorder",
      footprintW: 1,
      footprintH: 1,
    })
    .onConflictDoNothing();
  await deps.db
    .insert(schema.spaceItems)
    .values({ id: spaceItemId, spaceId, zoneId, itemKey: "recorder", tx: 16, ty: 6 });
  const endedAt = new Date(Date.now() - 10000);
  async function insert(data: Partial<typeof schema.recordings.$inferInsert> = {}) {
    const id = data.id ?? Bun.randomUUIDv7();
    const [row] = await deps.db
      .insert(schema.recordings)
      .values({
        id,
        spaceId,
        zoneId,
        spaceItemId,
        objectKey: `spaces/${spaceId}/recordings/${id}.mp4`,
        status: "ready",
        startedAt: new Date(+endedAt - 1000),
        endedAt,
        durationMs: 1000,
        sizeBytes: 3,
        startedBy: owner.auth.user.userId,
        ...data,
      })
      .returning();
    return row!;
  }
  return { owner, spaceId, zoneId, insert, endedAt };
}

test("F-MED-11: HTTP membership, private downloads, cursor ties and staff soft deletion", async () => {
  const { owner, spaceId, insert, endedAt } = await recordingFixture("rec-owner@ex.vn");
  const member = await login("rec-member@ex.vn");
  const guest = await login("rec-guest@ex.vn");
  const other = await recordingFixture("rec-outsider@ex.vn");
  const outsider = other.owner;
  const unrelated = await other.insert();
  const admin = await login("rec-admin@ex.vn");
  await deps.db.insert(schema.spaceMembers).values([
    { spaceId, userId: member.auth.user.userId, role: "member" },
    { spaceId, userId: admin.auth.user.userId, role: "admin" },
    { spaceId, userId: guest.auth.user.userId, role: "guest" },
  ]);
  const a = await insert({ id: "0194d6c0-0000-7000-8000-000000000001", startedBy: member.auth.user.userId });
  const b = await insert({ id: "0194d6c0-0000-7000-8000-000000000002", startedBy: null });
  expect((await owner.http(`/recordings/${unrelated.id}/download`)).status).toBe(404);
  expect((await owner.http(`/recordings/${unrelated.id}`, { method: "DELETE" })).status).toBe(404);
  const hidden = [
    await insert({ status: "failed", startedAt: null, endedAt: null, durationMs: null, sizeBytes: null }),
    await insert({ status: "cancelled", startedAt: null, endedAt: null, durationMs: null, sizeBytes: null }),
    await insert({ deletedAt: endedAt }),
    await insert({ endedAt: new Date(+endedAt - 30 * 86400000) }),
  ];
  const list = `/spaces/${spaceId}/recordings`;
  const path = `/recordings/${a.id}`;
  const download = `${path}/download`;
  for (const [http, status] of [
    [client(), 401],
    [guest.http, 403],
    [outsider.http, 404],
  ] as const) {
    expect((await http(list)).status).toBe(status);
    expect((await http(download)).status).toBe(status);
    expect((await http(`${path}/playback`)).status).toBe(status);
    expect((await http(path, { method: "DELETE" })).status).toBe(status);
  }
  for (const row of hidden) {
    expect((await member.http(`/recordings/${row.id}/download`)).status).toBe(404);
    expect((await member.http(`/recordings/${row.id}/playback`)).status).toBe(404);
    expect((await owner.http(`/recordings/${row.id}`, { method: "DELETE" })).status).toBe(404);
  }
  const first = await member.http(`${list}?limit=1`);
  expect(first.status).toBe(200);
  expect(first.body.items).toHaveLength(1);
  expect(first.body.items[0]).toMatchObject({
    recordingId: b.id,
    startedBy: null,
    expiresAt: new Date(+endedAt + 30 * 86400000).toISOString(),
  });
  expect(first.body.items[0]).not.toHaveProperty("objectKey");
  const second = await member.http(`${list}?limit=1&cursor=${first.body.nextCursor}`);
  expect(second.body.items[0]).toMatchObject({
    recordingId: a.id,
    startedBy: { userId: member.auth.user.userId },
  });
  expect(second.body.nextCursor).toBeNull();
  expect((await member.http(`${list}?cursor=${first.body.nextCursor}x`)).status).toBe(400);
  expect((await member.http(path, { method: "DELETE" })).status).toBe(403);
  const disk = deps.objectStore as DiskObjectStore;
  disk.saveObject(a.objectKey, Buffer.from("mp4"), "video/mp4");
  try {
    expect((await fetch(`${base}/dev/objects/${a.objectKey}`)).status).toBe(403);
    const signed = await member.http(download);
    expect(signed.status).toBe(200);
    expect(Date.parse(signed.body.expiresAt) - Date.now()).toBeLessThanOrEqual(300000);
    const file = await fetch(signed.body.url);
    expect(file.status).toBe(200);
    expect(file.headers.get("content-disposition")).toStartWith("attachment");
    expect(file.headers.get("content-type")).toBe("video/mp4");
    expect(await file.text()).toBe("mp4");
    const forged = new URL(signed.body.url);
    forged.searchParams.set("disposition", "inline");
    expect((await fetch(forged)).status).toBe(403);
    expect((await admin.http(path, { method: "DELETE" })).status).toBe(204);
    expect((await member.http(download)).status).toBe(404);
    expect(await disk.head(a.objectKey)).not.toBeNull();
    const stored = (await deps.db.select().from(schema.recordings)).find((row) => row.id === a.id);
    expect(stored).toEqual({ ...a, deletedAt: expect.any(Date) });
    expect((await owner.http(`/recordings/${b.id}`, { method: "DELETE" })).status).toBe(204);
    expect((await member.http(list)).body.items).toEqual([]);
  } finally {
    await disk.delete(a.objectKey);
  }
});

function signWebhook(body: string) {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const payload = encode({
    iss: webhookKey,
    exp: Math.floor(Date.now() / 1000) + 60,
    sha256: createHash("sha256").update(body).digest("base64"),
  });
  const token = `${encode({ alg: "HS256", typ: "JWT" })}.${payload}`;
  return `${token}.${createHmac("sha256", webhookSecret).update(token).digest("base64url")}`;
}

test("F-MED-11: the list shows processing and failed recordings that started, and playback is inline", async () => {
  const { owner, spaceId, insert, endedAt } = await recordingFixture("rec-statuses@ex.vn");
  const startedAt = new Date(+endedAt - 65_000);
  const ready = await insert({
    id: "0194d6c0-0000-7000-8000-000000000011",
    durationMs: 64_000,
    sizeBytes: 9,
  });
  const processing = await insert({
    id: "0194d6c0-0000-7000-8000-000000000012",
    status: "processing",
    startedAt,
    durationMs: null,
    sizeBytes: null,
  });
  const failed = await insert({
    id: "0194d6c0-0000-7000-8000-000000000013",
    status: "failed",
    startedAt,
    durationMs: null,
    sizeBytes: null,
  });
  const listed = await owner.http(`/spaces/${spaceId}/recordings`);
  expect(listed.status).toBe(200);
  expect(
    listed.body.items.map(
      (item: { recordingId: string; status: string; sizeBytes: number | null; durationMs: number }) => ({
        recordingId: item.recordingId,
        status: item.status,
        sizeBytes: item.sizeBytes,
        durationMs: item.durationMs,
      }),
    ),
  ).toEqual([
    { recordingId: failed.id, status: "failed", sizeBytes: null, durationMs: 65_000 },
    { recordingId: processing.id, status: "processing", sizeBytes: null, durationMs: 65_000 },
    { recordingId: ready.id, status: "ready", sizeBytes: 9, durationMs: 64_000 },
  ]);
  for (const row of [processing, failed]) {
    expect((await owner.http(`/recordings/${row.id}/download`)).status).toBe(404);
    expect((await owner.http(`/recordings/${row.id}/playback`)).status).toBe(404);
  }
  const disk = deps.objectStore as DiskObjectStore;
  disk.saveObject(ready.objectKey, Buffer.from("mp4"), "video/mp4");
  try {
    const signed = await owner.http(`/recordings/${ready.id}/playback`);
    expect(signed.status).toBe(200);
    expect(Date.parse(signed.body.expiresAt) - Date.now()).toBeLessThanOrEqual(300000);
    const file = await fetch(signed.body.url);
    expect(file.status).toBe(200);
    expect(file.headers.get("content-disposition")).toStartWith("inline");
    expect(file.headers.get("content-type")).toBe("video/mp4");
    expect(await file.text()).toBe("mp4");
  } finally {
    await disk.delete(ready.objectKey);
  }
});

test("F-MED-11: only verified terminal webhooks matching the stored egress publish once, without writing status", async () => {
  const { insert, spaceId, zoneId } = await recordingFixture("rec-webhook@ex.vn");
  const pending = (egressId: string) =>
    insert({ egressId, status: "processing", sizeBytes: null, durationMs: null });
  const ok = await pending("EG_ok");
  const failed = await pending("EG_failed");
  const limit = await pending("EG_limit");
  const over = await pending("EG_over");
  const roomName = `zone-${zoneId}`;
  const events: BusEvent[] = [];
  const handle = await deps.eventBus.subscribe(
    { group: "recording-test", consumer: "worker", types: ["recording.egress_ended"] },
    async (event) => {
      events.push(event);
    },
  );
  const send = async (body: string, authorization = signWebhook(body), type = "application/webhook+json") =>
    client()("/webhooks/livekit", { method: "POST", body, headers: { "content-type": type, authorization } });
  const ended = (row: typeof ok, status: string, duration: string, overrides: Record<string, unknown> = {}) =>
    JSON.stringify(
      {
        event: "egress_ended",
        egressInfo: {
          egressId: row.egressId,
          roomName,
          status,
          fileResults:
            status === "EGRESS_FAILED" ? [] : [{ filename: row.objectKey, size: "3456", duration }],
          ...overrides,
        },
      },
      null,
      2,
    );
  try {
    const body = ended(ok, "EGRESS_COMPLETE", "7200000000000");
    expect((await send(body, "")).status).toBe(401);
    expect((await send(`${body} `, signWebhook(body))).status).toBe(401);
    expect((await send(JSON.stringify({ event: "participant_joined" }))).status).toBe(204);
    expect((await send(ended(ok, "EGRESS_COMPLETE", "1000000", { egressId: "unknown" }))).status).toBe(204);
    expect((await send(ended(ok, "EGRESS_COMPLETE", "1000000", { roomName: "other" }))).status).toBe(400);
    expect((await send(ended(ok, "EGRESS_COMPLETE", "1000000", { egressId: failed.egressId }))).status).toBe(
      400,
    );
    const providerLimit = await send(ended(limit, "EGRESS_LIMIT_REACHED", "7200000000000"));
    const excessDuration = await send(ended(over, "EGRESS_COMPLETE", "7200001000000"));
    expect(providerLimit.status).toBe(204);
    expect(excessDuration.status).toBe(503);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "recording.egress_ended",
      spaceId,
      data: {
        recordingId: limit.id,
        egressId: limit.egressId,
        outcome: "limit_reached",
        durationMs: 7200000,
        sizeBytes: 3456,
      },
    });
    expect((await send(body)).status).toBe(204);
    expect((await send(body, signWebhook(body), "application/json")).status).toBe(204);
    expect((await send(ended(failed, "EGRESS_FAILED", "0"))).status).toBe(204);
    expect(events).toHaveLength(3);
    expect(events[1]).toMatchObject({
      type: "recording.egress_ended",
      spaceId,
      data: {
        recordingId: ok.id,
        egressId: ok.egressId,
        outcome: "complete",
        durationMs: 7200000,
        sizeBytes: 3456,
      },
    });
    expect(events[2]).toMatchObject({
      type: "recording.egress_ended",
      spaceId,
      data: {
        recordingId: failed.id,
        egressId: failed.egressId,
        outcome: "failed",
        durationMs: null,
        sizeBytes: null,
      },
    });
    const rows = await deps.db.select().from(schema.recordings);
    for (const row of [ok, failed, limit, over]) expect(rows.find((r) => r.id === row.id)).toEqual(row);
  } finally {
    await handle.stop();
  }
});

describe("personal calendar feed (F-CAL-07)", () => {
  const download = (url: string) => fetch(url.replace("http://localhost:3001", base));

  test("the link is stable, public and readable as a calendar until it is rotated", async () => {
    expect((await client()("/me/calendar-feed")).status).toBe(401);
    expect((await client()("/me/calendar-feed/rotate", { method: "POST" })).status).toBe(401);
    const me = await login("calendar-feed@ex.vn");
    const first = await me.http("/me/calendar-feed");
    expect(first.status).toBe(200);
    expect(first.body.url).toMatch(/^http:\/\/localhost:3001\/v1\/calendar-feeds\/[\w-]{43}$/);
    expect((await me.http("/me/calendar-feed")).body).toEqual(first.body);

    const feed = await download(first.body.url);
    expect(feed.status).toBe(200);
    expect(feed.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(feed.headers.get("cache-control")).toBe("private, no-store");
    expect(await feed.text()).toStartWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n");

    const rotated = await me.http("/me/calendar-feed/rotate", { method: "POST" });
    expect(rotated.status).toBe(200);
    expect(rotated.body.url).not.toBe(first.body.url);
    const old = await download(first.body.url);
    expect(old.status).toBe(410);
    expect(old.headers.get("content-type")).toContain("application/json");
    expect((await old.json()).error.code).toBe("gone");
    expect((await download(rotated.body.url)).status).toBe(200);
    expect((await download(`${base}/v1/calendar-feeds/${"x".repeat(43)}`)).status).toBe(404);
  });

  test("each link serves at most 60 requests an hour", async () => {
    const a = await login("calendar-limit-a@ex.vn");
    const b = await login("calendar-limit-b@ex.vn");
    const url: string = (await a.http("/me/calendar-feed")).body.url;
    const other: string = (await b.http("/me/calendar-feed")).body.url;
    for (let i = 0; i < 60; i++) expect((await download(url)).status).toBe(200);
    const denied = await download(url);
    expect(denied.status).toBe(429);
    expect(Number(denied.headers.get("retry-after"))).toBeGreaterThan(0);
    expect((await download(other)).status).toBe(200);
  });
});

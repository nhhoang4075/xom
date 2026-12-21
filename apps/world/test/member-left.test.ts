/**
 * BusEvent `member.left` -> the world closes that user's connection in that space within 2 s (spec/01 §4.11, spec/04 §13).
 * Real Postgres (own database `${TEST_DB_NAME ?? "xom_world_test"}_evict`), real Bun.serve on port 0, MemoryEventBus injected
 * (plus a real Redis stream when TEST_REDIS_URL is set). Time is a FakeClock; only real-time waits are loopback frames.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  ConsoleMailer,
  DiskObjectStore,
  EddsaTokenSigner,
  FakeClock,
  FakeCollabGateway,
  FakeHumanCheck,
  FakeIdentityProvider,
  FakeMediaProvider,
  MemoryEventBus,
  MemoryPresenceStore,
  MemoryRateLimiter,
  MemoryUserTopic,
  RedisEventBus,
  type RedisEventBusOptions,
  randomIds,
  SharedRedis,
} from "@xom/adapters";
import type { EventBus } from "@xom/core/ports/event-bus";
import { createDb, runMigrations, schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { decodeServerMessage, encodeClientMessage } from "@xom/protocol/codec";
import { type ClientMessage, PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol/realtime";
import {
  banMember,
  createSpace,
  DEFAULT_CONFIG,
  type Deps,
  issueConnectionToken,
  removeMember,
} from "@xom/services";
import { SQL } from "bun";
import type { WorldConfig } from "#src/config/config.ts";
import type { Conn } from "#src/connection.ts";
import { createMemberEviction, MEMBER_LEFT_MAX_AGE_MS } from "#src/member-eviction.ts";
import { startWorld, type WorldServer } from "#src/server.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_world_test"}_evict`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const ORIGIN = "http://web.test";
const TEST_REDIS_URL = process.env.TEST_REDIS_URL || undefined;
const { users, spaceMembers } = schema;

let deps: Deps;
let dbUrl: string;
let close: () => Promise<void>;
const clock = new FakeClock(new Date("2026-10-24T03:00:00.000Z"));
const quiet = { info() {}, warn() {}, error() {} };
const worlds: WorldServer[] = [];

beforeAll(async () => {
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB}`);
  await admin.close();
  dbUrl = ADMIN.replace(/\/[^/]*$/, `/${DB}`);
  await runMigrations(dbUrl);
  const c = createDb(dbUrl);
  close = c.close;
  deps = {
    db: c.db,
    clock,
    ids: randomIds,
    mailer: new ConsoleMailer(() => {}),
    humanCheck: new FakeHumanCheck(),
    media: new FakeMediaProvider(),
    identity: new FakeIdentityProvider(),
    signer: EddsaTokenSigner.ephemeral(clock),
    objectStore: new DiskObjectStore({
      baseDir: ".data/test-world-evict-objects",
      apiOrigin: "http://localhost:3001",
      secret: "world-test-object-secret-123456",
      clock,
    }),
    rateLimiter: new MemoryRateLimiter(clock),
    collab: new FakeCollabGateway(),
    eventBus: new MemoryEventBus(),
    config: {
      ...DEFAULT_CONFIG,
      webOrigin: ORIGIN,
      worldUrl: "ws://localhost/ws",
      refreshTokenSecret: "world-refresh-secret-0123456789abcdef",
      cursorSecret: "world-cursor-secret-0123456789abcdef",
    },
  };
});

afterAll(async () => {
  for (const w of worlds) await w.shutdown();
  await close?.();
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.close();
});

// ---------- helpers ----------

async function startOn(bus: EventBus | undefined, instance: string): Promise<WorldServer> {
  const w = await startWorld({
    config: {
      appEnv: "test",
      databaseUrl: dbUrl,
      port: 0,
      webOrigin: ORIGIN,
      instance,
    } satisfies WorldConfig,
    db: deps.db,
    clock,
    media: new FakeMediaProvider(),
    presenceStore: new MemoryPresenceStore(clock),
    bus,
    userTopic: new MemoryUserTopic(),
    timers: false,
    logger: quiet,
  });
  worlds.push(w);
  return w;
}

let n = 0;
async function mkUser(label: string): Promise<string> {
  n++;
  const id = Bun.randomUUIDv7();
  await deps.db
    .insert(users)
    .values({ id, handle: `${label}_${n}`, email: `${label}${n}@ex.vn`, displayName: `${label} ${n}` });
  return id;
}

async function mkSpace(owner: string, members: string[]): Promise<string> {
  const space = await createSpace(deps, owner, {
    name: "Xóm Test",
    // club_house still uses the shared test map; team_office has its own real map
    templateKey: "club_house",
    visibility: "private",
    description: "",
  });
  await deps.db
    .insert(spaceMembers)
    .values(members.map((userId) => ({ spaceId: space.spaceId, userId, role: "member" as const })));
  return space.spaceId;
}

class Client {
  readonly msgs: ServerMessage[] = [];
  closed: { code: number; reason: string; at: number } | null = null;
  constructor(readonly ws: WebSocket) {
    ws.binaryType = "arraybuffer";
    ws.addEventListener("message", (ev) => {
      const d = decodeServerMessage(new Uint8Array(ev.data as ArrayBuffer));
      if (d.ok) this.msgs.push(d.message);
    });
    ws.addEventListener("close", (ev) => {
      this.closed = { code: ev.code, reason: ev.reason, at: performance.now() };
    });
  }
  send(msg: ClientMessage) {
    this.ws.send(encodeClientMessage(msg) as Uint8Array<ArrayBuffer>);
  }
  closing() {
    return this.msgs.find((m) => m.type === "connection:closing");
  }
  async until<T>(find: () => T | undefined, timeoutMs = 3000): Promise<T> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const v = find();
      if (v !== undefined) return v;
      if (Date.now() > end) throw new Error(`timeout; got ${this.msgs.map((m) => m.type).join(",")}`);
      await Bun.sleep(2);
    }
  }
}

async function enter(w: WorldServer, spaceId: string, userId: string): Promise<Client> {
  const { connectionToken } = await issueConnectionToken(deps, userId, spaceId);
  const url = `ws://localhost:${w.port}/ws?token=${encodeURIComponent(connectionToken)}`;
  const c = await new Promise<Client>((resolve, reject) => {
    const ws = new WebSocket(url, { headers: { origin: ORIGIN } } as never);
    ws.addEventListener("open", () => resolve(new Client(ws)), { once: true });
    ws.addEventListener("error", () => reject(new Error("socket error")), { once: true });
  });
  c.send({ type: "space:join", spaceId, protocolVersion: PROTOCOL_VERSION });
  await c.until(() => c.msgs.find((m) => m.type === "space:snapshot"));
  return c;
}

const memberLeft = (
  spaceId: string | null,
  userId: string,
  reason: "left" | "removed" | "banned",
  t = clock.now().getTime(),
): BusEvent => ({
  busEventId: Bun.randomUUIDv7(),
  type: "member.left",
  v: 1,
  t,
  spaceId,
  data: { userId, reason },
});

/** Wait up to `ms` for a client to be closed; false if it stayed open. */
const staysOpen = async (c: Client, ms = 150) => {
  await Bun.sleep(ms);
  return c.closed === null && c.closing() === undefined;
};

// ---------- tests, run on every bus the machine can offer ----------

type Rig = { bus: EventBus; stopAfter?: () => Promise<void> };
const rigs: { name: string; make: () => Rig }[] = [
  { name: "MemoryEventBus", make: () => ({ bus: new MemoryEventBus() }) },
];
if (TEST_REDIS_URL) {
  rigs.push({
    name: "RedisEventBus (TEST_REDIS_URL)",
    make: () => {
      const redis = new SharedRedis(TEST_REDIS_URL);
      const stream = `test-${Bun.randomUUIDv7()}:bus:world`;
      const opts: RedisEventBusOptions = {
        stream,
        blockMs: 50,
        onDeadLetter: () => {},
        onOverflow: () => {},
      };
      const bus = new RedisEventBus(redis, opts);
      return {
        bus,
        stopAfter: async () => {
          await redis.client.del(stream, `${stream}:dead`);
          await redis.close();
        },
      };
    },
  });
}

for (const rig of rigs) {
  describe(`member.left over ${rig.name}`, () => {
    let bus: EventBus;
    let w: WorldServer;
    let stop: (() => Promise<void>) | undefined;
    beforeAll(async () => {
      const r = rig.make();
      bus = r.bus;
      stop = r.stopAfter;
      w = await startOn(bus, `world-${Bun.randomUUIDv7()}`);
    });
    afterAll(async () => {
      await w.shutdown();
      await stop?.();
    });

    test("(a) banned: A gets connection:closing banned/retryable:false and the socket closes in < 2000 ms; B stays", async () => {
      const [owner, a, b] = [await mkUser("owner"), await mkUser("an"), await mkUser("minh")];
      const spaceId = await mkSpace(owner, [a, b]);
      const A = await enter(w, spaceId, a);
      const B = await enter(w, spaceId, b);
      const t0 = performance.now();
      await banMember({ ...deps, eventBus: bus }, owner, spaceId, { userId: a });
      await A.until(() => A.closed ?? undefined, 2000);
      const elapsed = (A.closed?.at ?? Number.POSITIVE_INFINITY) - t0;
      console.log(`[${rig.name}] ban service -> socket closed: ${elapsed.toFixed(1)} ms`);
      expect(elapsed).toBeLessThan(2000);
      expect(A.closing()).toMatchObject({ type: "connection:closing", reason: "banned", retryable: false });
      expect(await staysOpen(B)).toBe(true);
      B.ws.close();
    });

    test("(b) removeMember: a kick closes with reason removed and a leave with reason normal, both in < 2000 ms and non-retryable", async () => {
      const [owner, a, b, c] = [
        await mkUser("owner"),
        await mkUser("an"),
        await mkUser("minh"),
        await mkUser("lan"),
      ];
      const spaceId = await mkSpace(owner, [a, b, c]);
      const A = await enter(w, spaceId, a);
      const B = await enter(w, spaceId, b);
      const C = await enter(w, spaceId, c);
      const t0 = performance.now();
      await removeMember({ ...deps, eventBus: bus }, owner, spaceId, a);
      await removeMember({ ...deps, eventBus: bus }, b, spaceId, b);
      await A.until(() => A.closed ?? undefined, 2000);
      await B.until(() => B.closed ?? undefined, 2000);
      const elapsed =
        Math.max(A.closed?.at ?? Number.POSITIVE_INFINITY, B.closed?.at ?? Number.POSITIVE_INFINITY) - t0;
      console.log(`[${rig.name}] removeMember -> sockets closed: ${elapsed.toFixed(1)} ms`);
      expect(elapsed).toBeLessThan(2000);
      expect(A.closing()).toMatchObject({ reason: "removed", retryable: false });
      expect(B.closing()).toMatchObject({ reason: "normal", retryable: false });
      expect(await staysOpen(C)).toBe(true);
      C.ws.close();
    });

    test("(c) an event for one space only closes that space's connection; null spaceId closes nobody", async () => {
      const [owner, a] = [await mkUser("owner"), await mkUser("an")];
      const space1 = await mkSpace(owner, [a]);
      const space2 = await mkSpace(owner, [a]);
      const A1 = await enter(w, space1, a);
      const A2 = await enter(w, space2, a);
      await bus.publish(memberLeft(null, a, "banned"));
      expect(await staysOpen(A1)).toBe(true);
      expect(await staysOpen(A2, 50)).toBe(true);
      await bus.publish(memberLeft(space1, a, "banned"));
      await A1.until(() => A1.closed ?? undefined, 2000);
      expect(A1.closing()).toMatchObject({ reason: "banned", retryable: false });
      expect(await staysOpen(A2)).toBe(true);
      A2.ws.close();
    });

    test("(d) the same event twice, and an event for a user with no connection, are harmless", async () => {
      const [owner, a, b] = [await mkUser("owner"), await mkUser("an"), await mkUser("minh")];
      const spaceId = await mkSpace(owner, [a, b]);
      const A = await enter(w, spaceId, a);
      const ev = memberLeft(spaceId, a, "removed");
      await bus.publish(ev);
      await bus.publish(ev);
      await bus.publish(memberLeft(spaceId, await mkUser("ghost"), "banned"));
      await A.until(() => A.closed ?? undefined, 2000);
      expect(A.msgs.filter((m) => m.type === "connection:closing")).toHaveLength(1);
      // the world still serves new connections
      const B = await enter(w, spaceId, b);
      expect(await staysOpen(B)).toBe(true);
      B.ws.close();
    });
  });
}

describe("every world instance receives every event (own group per instance)", () => {
  test("two instances on one bus both close their own copy of the user's connection", async () => {
    const bus = new MemoryEventBus();
    const w1 = await startOn(bus, "world-1");
    const w2 = await startOn(bus, "world-2");
    const [owner, a, b] = [await mkUser("owner"), await mkUser("an"), await mkUser("minh")];
    const spaceId = await mkSpace(owner, [a, b]);
    const A1 = await enter(w1, spaceId, a);
    const A2 = await enter(w2, spaceId, a);
    const B2 = await enter(w2, spaceId, b);
    await bus.publish(memberLeft(spaceId, a, "banned"));
    await A1.until(() => A1.closed ?? undefined, 2000);
    await A2.until(() => A2.closed ?? undefined, 2000);
    expect(A1.closing()).toMatchObject({ reason: "banned" });
    expect(A2.closing()).toMatchObject({ reason: "banned" });
    expect(await staysOpen(B2)).toBe(true);
  });
});

describe("(e) shutdown", () => {
  test("stops the subscription and leaves nothing open; later events are not delivered", async () => {
    const inner = new MemoryEventBus();
    let stops = 0;
    let handled = 0;
    const bus: EventBus = {
      publish: (e) => inner.publish(e),
      subscribe: async (sub, handler) => {
        const h = await inner.subscribe(sub, async (e) => {
          handled++;
          await handler(e);
        });
        return {
          stop: async () => {
            stops++;
            await h.stop();
          },
        };
      },
    };
    const w = await startOn(bus, "world-shutdown");
    const [owner, a] = [await mkUser("owner"), await mkUser("an")];
    const spaceId = await mkSpace(owner, [a]);
    const A = await enter(w, spaceId, a);
    await w.shutdown();
    expect(stops).toBe(2);
    await A.until(() => A.closed ?? undefined, 3000);
    await w.shutdown(); // idempotent
    expect(stops).toBe(2);
    const before = handled;
    await inner.publish(memberLeft(spaceId, a, "banned"));
    await Bun.sleep(100);
    expect(handled).toBe(before);
    // the group's only consumer is gone, so the same name can subscribe again (no leaked consumer)
    const again = await inner.subscribe(
      { group: "world:world-shutdown", consumer: "world-shutdown" },
      async () => {},
    );
    await again.stop();
  });
});

describe("handler robustness", () => {
  const conns: Conn[] = [];
  const closed: string[] = [];
  const errors: unknown[] = [];
  const revoked: string[] = [];
  const handler = createMemberEviction({
    log: { info() {}, warn() {}, error: (...a: unknown[]) => void errors.push(a) },
    now: () => clock.now().getTime(),
    runtimes: { ready: new Map() } as never,
    revokeMedia: (spaceId, userId) => void revoked.push(`${spaceId}:${userId}`),
    connections: () => conns,
    closeConn: (c, reason) => void closed.push(`${c.userId}:${reason}`),
    removePresence() {},
  });
  const conn = {
    userId: "u1",
    spaceId: "s1",
    state: "await_join",
    closing: false,
    runtime: null,
  } as unknown as Conn;
  conns.push(conn);

  test("(c) wrong-shaped, null-space and stale events never throw and close nobody", () => {
    const base = memberLeft("s1", "u1", "banned");
    expect(() => handler(null as never)).not.toThrow();
    expect(() => handler({ ...base, data: undefined } as never)).not.toThrow();
    expect(() => handler({ ...base, data: { userId: "u1", reason: "weird" } } as never)).not.toThrow();
    expect(() => handler({ ...base, spaceId: null })).not.toThrow();
    expect(() =>
      handler(memberLeft("s1", "u1", "banned", clock.now().getTime() - MEMBER_LEFT_MAX_AGE_MS - 1)),
    ).not.toThrow();
    expect(closed).toEqual([]);
    expect(revoked).toEqual([]);
  });
  test("a fresh matching event closes exactly the matching connection; other space or user is untouched", () => {
    handler(memberLeft("s2", "u1", "banned"));
    handler(memberLeft("s1", "u2", "banned"));
    expect(closed).toEqual([]);
    handler(memberLeft("s1", "u1", "banned"));
    expect(closed).toEqual(["u1:banned"]);
    expect(revoked).toEqual(["s2:u1", "s1:u2", "s1:u1"]);
  });
});

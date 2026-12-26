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
  randomIds,
} from "@xom/adapters";
import type { MediaParticipantRemoval, MediaTokenOptions } from "@xom/core/ports/media";
import { TICK_MS } from "@xom/core/sim";
import { createDb, runMigrations, schema } from "@xom/db";
import { decodeServerMessage, encodeClientMessage } from "@xom/protocol/codec";
import { type ClientMessage, PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol/realtime";
import { createSpace, DEFAULT_CONFIG, type Deps, issueConnectionToken } from "@xom/services";
import { SQL } from "bun";
import { and, eq } from "drizzle-orm";
import type { WorldConfig } from "#src/config/config.ts";
import { startWorld, type WorldServer } from "#src/server.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_world_test"}_media`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const ORIGIN = "http://web.test";
const { users, spaceMembers, zones } = schema;

let deps: Deps;
let world: WorldServer;
let close: () => Promise<void>;
class GatedMediaProvider extends FakeMediaProvider {
  gate: Promise<void> | null = null;
  failFor: string | null = null;
  readonly signedAt: { identity: string; mediaRoom: string; at: number }[] = [];

  override async signToken(options: MediaTokenOptions) {
    this.signedAt.push({
      identity: options.identity,
      mediaRoom: options.mediaRoom,
      at: clock.now().getTime(),
    });
    return super.signToken(options);
  }

  override async removeParticipant(removal: MediaParticipantRemoval): Promise<void> {
    await super.removeParticipant(removal);
    await this.gate;
    if (removal.identity === this.failFor) throw new Error("livekit unavailable");
  }
}

const media = new GatedMediaProvider();
const bus = new MemoryEventBus();
const clock = new FakeClock(new Date("2026-12-07T03:00:00.000Z"));
const quiet = { info() {}, warn() {}, error() {} };
const live = new Set<Client>();

beforeAll(async () => {
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB}`);
  await admin.close();
  const url = ADMIN.replace(/\/[^/]*$/, `/${DB}`);
  await runMigrations(url);
  const c = createDb(url);
  close = c.close;
  deps = {
    db: c.db,
    clock,
    ids: randomIds,
    mailer: new ConsoleMailer(() => {}),
    humanCheck: new FakeHumanCheck(),
    media,
    identity: new FakeIdentityProvider(),
    signer: EddsaTokenSigner.ephemeral(clock),
    objectStore: new DiskObjectStore({
      baseDir: ".data/test-world-media-objects",
      apiOrigin: "http://localhost:3001",
      secret: "world-test-object-secret-123456",
      clock,
    }),
    rateLimiter: new MemoryRateLimiter(clock),
    presenceStore: new MemoryPresenceStore(clock),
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
  world = await startWorld({
    config: {
      appEnv: "test",
      databaseUrl: url,
      port: 0,
      webOrigin: ORIGIN,
      instance: "world-media-test",
    } satisfies WorldConfig,
    db: c.db,
    clock,
    media,
    presenceStore: new MemoryPresenceStore(clock),
    bus,
    userTopic: new MemoryUserTopic(),
    timers: false,
    sleep: async (ms) => clock.advance(ms),
    retrySleep: () => Bun.sleep(1),
    logger: quiet,
  });
});

afterAll(async () => {
  for (const c of live) c.ws.close();
  await world?.shutdown();
  await close?.();
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.close();
});

const settle = (ms = 12) => Bun.sleep(ms);
let n = 0;

async function mkUser(label: string): Promise<string> {
  n++;
  const id = Bun.randomUUIDv7();
  await deps.db.insert(users).values({
    id,
    handle: `${label}_${n}`,
    email: `${label}${n}@ex.vn`,
    displayName: `${label} ${n}`,
  });
  return id;
}

interface Env {
  spaceId: string;
  a: string;
  b: string;
  meeting: string;
}

async function mkEnv(meetingMode?: "quiet" | "stage"): Promise<Env> {
  const owner = await mkUser("owner");
  const [a, b] = [await mkUser("an"), await mkUser("minh")];
  const space = await createSpace(deps, owner, {
    name: "Xóm Test",
    templateKey: "club_house",
    visibility: "private",
    description: "",
  });
  await deps.db.insert(spaceMembers).values([
    { spaceId: space.spaceId, userId: a, role: "member" },
    { spaceId: space.spaceId, userId: b, role: "member" },
  ]);
  const rows = await deps.db.select().from(zones).where(eq(zones.spaceId, space.spaceId));
  const meeting = rows.find((r) => r.zoneKey === "meeting-a")?.id;
  if (!meeting) throw new Error("meeting-a zone missing");
  if (meetingMode) await deps.db.update(zones).set({ mode: meetingMode }).where(eq(zones.id, meeting));
  return { spaceId: space.spaceId, a, b, meeting };
}

class Client {
  readonly msgs: ServerMessage[] = [];
  serverTick = 0;
  shortId = -1;
  constructor(readonly ws: WebSocket) {
    ws.binaryType = "arraybuffer";
    ws.addEventListener("message", (ev) => {
      const d = decodeServerMessage(new Uint8Array(ev.data as ArrayBuffer));
      if (!d.ok) return;
      this.msgs.push(d.message);
      if (d.message.type === "space:snapshot") this.serverTick = d.message.tick;
    });
  }
  send(msg: ClientMessage) {
    this.ws.send(encodeClientMessage(msg) as Uint8Array<ArrayBuffer>);
  }
  of<T extends ServerMessage["type"]>(type: T): Extract<ServerMessage, { type: T }>[] {
    return this.msgs.filter((m) => m.type === type) as Extract<ServerMessage, { type: T }>[];
  }
  async until<T>(find: () => T | undefined, timeoutMs = 2000): Promise<T> {
    const end = Date.now() + timeoutMs;
    for (;;) {
      const v = find();
      if (v !== undefined) return v;
      if (Date.now() > end) throw new Error(`timeout; got ${this.msgs.map((m) => m.type).join(",")}`);
      await Bun.sleep(3);
    }
  }
  waitFor<T extends ServerMessage["type"]>(
    type: T,
    pred: (m: Extract<ServerMessage, { type: T }>) => boolean = () => true,
  ) {
    return this.until(() => this.of(type).find(pred));
  }
  pos(): { x: number; y: number } | undefined {
    for (let i = this.msgs.length - 1; i >= 0; i--) {
      const m = this.msgs[i];
      if (m?.type === "avatars:delta") {
        const row = m.avatars.find((r) => r[0] === this.shortId);
        if (row) return { x: row[1], y: row[2] };
      }
      if (m?.type === "space:snapshot") {
        const a = m.avatars.find((v) => v.shortId === this.shortId);
        if (a) return { x: a.x, y: a.y };
      }
    }
    return undefined;
  }
  move(dx: number, dy: number) {
    this.send({ type: "avatar:move", tick: this.serverTick + 1, dx, dy });
  }
}

async function enter(env: Env, userId: string): Promise<Client> {
  const { connectionToken } = await issueConnectionToken(deps, userId, env.spaceId);
  const url = `ws://localhost:${world.port}/ws?token=${encodeURIComponent(connectionToken)}`;
  const c = await new Promise<Client>((resolve, reject) => {
    const ws = new WebSocket(url, { headers: { origin: ORIGIN } } as never);
    ws.addEventListener(
      "open",
      () => {
        const client = new Client(ws);
        live.add(client);
        resolve(client);
      },
      { once: true },
    );
    ws.addEventListener("error", () => reject(new Error("socket error")), { once: true });
  });
  c.send({ type: "space:join", spaceId: env.spaceId, protocolVersion: PROTOCOL_VERSION });
  const snap = await c.waitFor("space:snapshot");
  c.shortId = snap.self.shortId;
  return c;
}

async function tick(times = 1) {
  for (let i = 0; i < times; i++) {
    await settle(6);
    clock.advance(Math.round(TICK_MS));
    world.tickOnce();
    for (const c of live) c.serverTick += 1;
  }
  await settle();
}

async function drive(c: Client, dx: number, dy: number, done: () => boolean, maxTicks = 120) {
  for (let i = 0; i < maxTicks && !done(); i++) {
    c.move(dx, dy);
    await tick();
  }
  c.move(0, 0);
  await tick();
  expect(done()).toBe(true);
}

async function walkIntoMeeting(c: Client, env: Env) {
  await drive(c, 0, 1, () => (c.pos()?.y ?? 0) >= 100);
  await drive(c, 1, 0, () => c.of("zone:entered").some((m) => m.zoneId === env.meeting));
}

const zoneMedia = (c: Client, env: Env) =>
  c.of("media:granted").filter((m) => m.mediaRoom === `zone-${env.meeting}`);

describe("media grants over the WebSocket (spec/04 section 8)", () => {
  test("the space grant follows space:snapshot with canPublish true and a 10 minute expiry", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const granted = await A.waitFor("media:granted");
    expect(granted).toMatchObject({
      mediaRoom: `space-${env.spaceId}`,
      zoneId: null,
      canPublish: true,
      url: "wss://media.fake.test",
    });
    expect(granted.expiresAt).toBe(clock.now().getTime() + 600 * 1000);
    const types = A.msgs.map((m) => m.type);
    expect(types.indexOf("media:granted")).toBeGreaterThan(types.indexOf("space:snapshot"));
    expect(A.of("media:granted")).toHaveLength(1);
  });

  test("entering a zone sends zone:entered, chat:history, then media:granted for that zone", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const B = await enter(env, env.b);
    await walkIntoMeeting(A, env);
    const granted = await A.until(() => zoneMedia(A, env)[0]);
    expect(granted).toMatchObject({ zoneId: env.meeting, canPublish: true });
    const types = A.msgs.map((m) => m.type);
    const entered = types.lastIndexOf("zone:entered");
    const history = types.lastIndexOf("chat:history");
    const grantedAt = A.msgs.indexOf(granted);
    expect(entered).toBeLessThan(history);
    expect(history).toBeLessThan(grantedAt);
    expect(zoneMedia(B, env)).toHaveLength(0);
  });

  test("a quiet zone grants canPublish false", async () => {
    const env = await mkEnv("quiet");
    const A = await enter(env, env.a);
    await walkIntoMeeting(A, env);
    const granted = await A.until(() => zoneMedia(A, env)[0]);
    expect(granted.canPublish).toBe(false);
  });

  test("a stage zone grants canPublish false while nobody is recorded on the stage", async () => {
    const env = await mkEnv("stage");
    const A = await enter(env, env.a);
    await walkIntoMeeting(A, env);
    const granted = await A.until(() => zoneMedia(A, env)[0]);
    expect(granted.canPublish).toBe(false);
  });

  test("leaving a zone sends zone:left to everyone and media:revoked left_zone to the leaver only", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const B = await enter(env, env.b);
    await walkIntoMeeting(A, env);
    await A.until(() => zoneMedia(A, env)[0]);
    await drive(A, -1, 0, () => A.of("zone:left").some((m) => m.zoneId === env.meeting));
    const revoked = await A.waitFor("media:revoked");
    expect(revoked).toMatchObject({ mediaRoom: `zone-${env.meeting}`, reason: "left_zone" });
    const types = A.msgs.map((m) => m.type);
    expect(types.lastIndexOf("zone:left")).toBeLessThan(types.indexOf("media:revoked"));
    await B.waitFor("zone:left", (m) => m.zoneId === env.meeting);
    expect(B.of("media:revoked")).toHaveLength(0);
  });

  test("media:renew is answered with a new grant for the own space and the own zone", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    await A.waitFor("media:granted");
    A.send({ type: "media:renew", mediaRoom: `space-${env.spaceId}` });
    await A.until(() => (A.of("media:granted").length >= 2 ? true : undefined));
    expect(A.of("media:granted")[1]).toMatchObject({ mediaRoom: `space-${env.spaceId}`, zoneId: null });

    await walkIntoMeeting(A, env);
    await A.until(() => zoneMedia(A, env)[0]);
    clock.advance(10_000);
    A.send({ type: "media:renew", mediaRoom: `zone-${env.meeting}` });
    await A.until(() => (zoneMedia(A, env).length >= 2 ? true : undefined));
    expect(zoneMedia(A, env)[1]).toMatchObject({ zoneId: env.meeting, canPublish: true });
  });

  test("media:renew is refused for a zone the avatar is not in and for the room of another space", async () => {
    const env = await mkEnv();
    const other = await mkEnv();
    const A = await enter(env, env.a);
    await A.waitFor("media:granted");
    A.send({ type: "media:renew", mediaRoom: `zone-${env.meeting}` });
    await A.waitFor("message:rejected", (m) => m.refType === "media:renew" && m.code === "forbidden");
    clock.advance(10_000);
    A.send({ type: "media:renew", mediaRoom: `space-${other.spaceId}` });
    await A.until(() => (A.of("message:rejected").length >= 2 ? true : undefined));
    expect(A.of("message:rejected")[1]).toMatchObject({ refType: "media:renew", code: "forbidden" });
    expect(A.of("media:granted")).toHaveLength(1);
  });

  test("media:renew is limited to 1 per 10 seconds", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    await A.waitFor("media:granted");
    clock.advance(10_000);
    A.send({ type: "media:renew", mediaRoom: `space-${env.spaceId}` });
    await A.until(() => (A.of("media:granted").length >= 2 ? true : undefined));
    A.send({ type: "media:renew", mediaRoom: `space-${env.spaceId}` });
    const limited = await A.waitFor("message:rejected", (m) => m.code === "rate_limited");
    expect(limited.refType).toBe("media:renew");
    clock.advance(10_000);
    A.send({ type: "media:renew", mediaRoom: `space-${env.spaceId}` });
    await A.until(() => (A.of("media:granted").length >= 3 ? true : undefined));
  });
});

const removalsOf = (userId: string) => media.removed.filter((r) => r.identity === userId);
const nextSecondMs = (ms: number) => (Math.floor(ms / 1000) + 1) * 1000;
const roomsRemovedFor = (userId: string) => [...new Set(removalsOf(userId).map((r) => r.mediaRoom))].sort();

async function walkOut(c: Client, env: Env) {
  await drive(c, -1, 0, () => c.of("zone:left").some((m) => m.zoneId === env.meeting));
}

async function walkBack(c: Client, env: Env) {
  const entered = () => c.of("zone:entered").filter((m) => m.zoneId === env.meeting).length;
  const before = entered();
  await drive(c, 1, 0, () => entered() > before);
}

const memberLeft = (env: Env, userId: string) =>
  bus.publish({
    busEventId: Bun.randomUUIDv7(),
    type: "member.left",
    v: 1,
    t: clock.now().getTime(),
    spaceId: env.spaceId,
    data: { userId, reason: "removed" },
  });

describe("the server removes people from media rooms", () => {
  test("leaving a zone removes the person from the zone room only, cut off at the moment of leaving", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    await walkIntoMeeting(A, env);
    await A.until(() => zoneMedia(A, env)[0]);
    await walkOut(A, env);
    const left = await A.waitFor("zone:left", (m) => m.zoneId === env.meeting);
    expect(removalsOf(env.a)).toEqual([
      { mediaRoom: `zone-${env.meeting}`, identity: env.a, revokeBeforeMs: nextSecondMs(left.t) },
    ]);
  });

  test("the zone room is removed again once the closed zone visit is written", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    await walkIntoMeeting(A, env);
    await A.until(() => zoneMedia(A, env)[0]);
    await walkOut(A, env);
    clock.advance(1500);
    await world.flush();
    await settle(30);
    expect(removalsOf(env.a)).toHaveLength(2);
    expect(removalsOf(env.a)[1]).toEqual({
      mediaRoom: `zone-${env.meeting}`,
      identity: env.a,
      revokeBeforeMs: nextSecondMs(clock.now().getTime()),
    });
  });

  test("the second removal is skipped when the person is back in the zone before the write", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    await walkIntoMeeting(A, env);
    await A.until(() => zoneMedia(A, env)[0]);
    await walkOut(A, env);
    await walkBack(A, env);
    await A.until(() => (zoneMedia(A, env).length === 2 ? true : undefined));
    await world.flush();
    await settle(30);
    expect(removalsOf(env.a)).toHaveLength(1);
  });

  test("a plain disconnect outside a zone removes nothing, even after the grace period", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    await A.waitFor("media:granted");
    A.ws.close();
    live.delete(A);
    await settle(30);
    clock.advance(31_000);
    await tick(2);
    expect(removalsOf(env.a)).toEqual([]);
  });

  test("a quick re-entry gets its grant only after the removal has completed", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    await walkIntoMeeting(A, env);
    await A.until(() => zoneMedia(A, env)[0]);
    const gate = Promise.withResolvers<void>();
    media.gate = gate.promise;
    const signedForZone = () =>
      media.signed.filter((s) => s.identity === env.a && s.mediaRoom === `zone-${env.meeting}`).length;
    try {
      await walkOut(A, env);
      await walkBack(A, env);
      await settle(60);
      expect(removalsOf(env.a)).toHaveLength(1);
      expect(signedForZone()).toBe(1);
      expect(zoneMedia(A, env)).toHaveLength(1);
    } finally {
      media.gate = null;
      gate.resolve();
    }
    await A.until(() => (zoneMedia(A, env).length === 2 ? true : undefined));
    expect(signedForZone()).toBe(2);
    const signs = media.signedAt.filter((s) => s.identity === env.a && s.mediaRoom === `zone-${env.meeting}`);
    expect(signs[1]?.at).toBeGreaterThanOrEqual(removalsOf(env.a)[0]?.revokeBeforeMs ?? Number.NaN);
  });

  test("a failing removal does not block the next grant, which ends its retries", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    await walkIntoMeeting(A, env);
    await A.until(() => zoneMedia(A, env)[0]);
    media.failFor = env.a;
    try {
      await walkOut(A, env);
      await walkBack(A, env);
      await A.until(() => (zoneMedia(A, env).length === 2 ? true : undefined));
      const calls = removalsOf(env.a).length;
      expect(calls).toBeGreaterThanOrEqual(2);
      await settle(30);
      expect(removalsOf(env.a)).toHaveLength(calls);
    } finally {
      media.failFor = null;
    }
  });

  test("member.left removes the person from the space room and the zone room they were in", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    await walkIntoMeeting(A, env);
    await A.until(() => zoneMedia(A, env)[0]);
    await memberLeft(env, env.a);
    await A.waitFor("connection:closing");
    expect(roomsRemovedFor(env.a)).toEqual([`space-${env.spaceId}`, `zone-${env.meeting}`]);
    expect(removalsOf(env.a).every((r) => r.revokeBeforeMs === nextSecondMs(clock.now().getTime()))).toBe(
      true,
    );
  });

  test("member.left still removes a person whose world socket is already gone", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    await walkIntoMeeting(A, env);
    await A.until(() => zoneMedia(A, env)[0]);
    A.ws.close();
    live.delete(A);
    await settle(30);
    expect(removalsOf(env.a)).toEqual([]);
    await memberLeft(env, env.a);
    await settle(30);
    expect(roomsRemovedFor(env.a)).toEqual([`space-${env.spaceId}`, `zone-${env.meeting}`]);
  });

  test("the membership re-check removes a person who is no longer a member", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    await A.waitFor("media:granted");
    await deps.db
      .delete(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, env.spaceId), eq(spaceMembers.userId, env.a)));
    await world.recheckMembership();
    await settle(30);
    expect(roomsRemovedFor(env.a)).toEqual([`space-${env.spaceId}`]);
  });
});

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  ConsoleMailer,
  DiskObjectStore,
  EddsaTokenSigner,
  FakeClock,
  FakeIdentityProvider,
  FakeMediaProvider,
  MemoryRateLimiter,
  randomIds,
} from "@xom/adapters";
import { MEDIA_TOKEN_TTL_SECONDS } from "@xom/core/rules";
import { TICK_MS } from "@xom/core/sim";
import { createDb, runMigrations, schema } from "@xom/db";
import { decodeServerMessage, encodeClientMessage } from "@xom/protocol/codec";
import { type ClientMessage, PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol/realtime";
import { createSpace, DEFAULT_CONFIG, type Deps, issueConnectionToken } from "@xom/services";
import { SQL } from "bun";
import { eq } from "drizzle-orm";
import type { WorldConfig } from "#src/config/config.ts";
import { startWorld, type WorldServer } from "#src/server.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_world_test"}_media`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const ORIGIN = "http://web.test";
const { users, spaceMembers, zones } = schema;

let deps: Deps;
let world: WorldServer;
let close: () => Promise<void>;
const media = new FakeMediaProvider();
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
    timers: false,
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
  test("the space grant follows space:snapshot with canPublish true and a 1 hour expiry", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const granted = await A.waitFor("media:granted");
    expect(granted).toMatchObject({
      mediaRoom: `space-${env.spaceId}`,
      zoneId: null,
      canPublish: true,
      url: "wss://media.fake.test",
    });
    expect(granted.expiresAt).toBe(clock.now().getTime() + MEDIA_TOKEN_TTL_SECONDS * 1000);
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

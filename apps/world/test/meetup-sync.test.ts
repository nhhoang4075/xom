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
  MemoryRateLimiter,
  MemoryUserTopic,
  randomIds,
} from "@xom/adapters";
import { createDb, runMigrations, schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { decodeServerMessage, encodeClientMessage } from "@xom/protocol/codec";
import { type ClientMessage, PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol/realtime";
import { createSpace, DEFAULT_CONFIG, type Deps, issueConnectionToken } from "@xom/services";
import { SQL } from "bun";
import { and, eq } from "drizzle-orm";
import type { WorldConfig } from "#src/config/config.ts";
import { startWorld, type WorldServer } from "#src/server.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_world_test"}_meetups`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const ORIGIN = "http://web.test";
const { meetups, meetupRsvps, users, spaceMembers, zones } = schema;

let deps: Deps;
let dbUrl: string;
let close: () => Promise<void>;
const clock = new FakeClock(new Date("2026-12-03T03:00:00.000Z"));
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
      baseDir: ".data/test-world-meetup-objects",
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

async function startOn(bus: MemoryEventBus, instance: string): Promise<WorldServer> {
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

const meetupEvent = (
  type: "meetup.started" | "meetup.ended" | "meetup.cancelled",
  spaceId: string,
  meetupId: string,
): BusEvent =>
  ({
    busEventId: Bun.randomUUIDv7(),
    type,
    v: 1,
    t: clock.now().getTime(),
    spaceId,
    data:
      type === "meetup.started"
        ? { meetupId, zoneId: null }
        : type === "meetup.ended"
          ? { meetupId, hostId: meetupId, zoneId: null, startsAt: 0, endsAt: 0 }
          : { meetupId },
  }) as BusEvent;

async function libraryZoneId(spaceId: string): Promise<string> {
  const [row] = await deps.db
    .select({ id: zones.id })
    .from(zones)
    .where(and(eq(zones.spaceId, spaceId), eq(zones.zoneKey, "library")));
  if (!row) throw new Error("library zone missing");
  return row.id;
}

async function mkMeetup(
  spaceId: string,
  hostId: string,
  zoneId: string,
  inviteeIds: string[],
): Promise<string> {
  const id = Bun.randomUUIDv7();
  const now = clock.now().getTime();
  await deps.db.insert(meetups).values({
    id,
    spaceId,
    zoneId,
    hostId,
    title: "Họp riêng",
    kind: "meeting",
    visibility: "invited",
    reserveZone: true,
    startsAt: new Date(now - 60_000),
    endsAt: new Date(now + 30 * 60_000),
  });
  if (inviteeIds.length > 0)
    await deps.db
      .insert(meetupRsvps)
      .values(inviteeIds.map((userId) => ({ meetupId: id, userId, invited: true, answer: null })));
  return id;
}

const ofType = <T extends ServerMessage["type"]>(c: Client, type: T) =>
  c.msgs.filter((m): m is Extract<ServerMessage, { type: T }> => m.type === type);

describe("live meetups in the world", () => {
  const bus = new MemoryEventBus();
  let w: WorldServer;
  beforeAll(async () => {
    w = await startOn(bus, `world-${Bun.randomUUIDv7()}`);
  });

  test("a meetup already live when the space loads is in the snapshot and its zone state", async () => {
    const [owner, a] = [await mkUser("owner"), await mkUser("an")];
    const spaceId = await mkSpace(owner, [a]);
    const library = await libraryZoneId(spaceId);
    const meetupId = await mkMeetup(spaceId, owner, library, [a]);
    const A = await enter(w, spaceId, a);
    const snap = ofType(A, "space:snapshot")[0];
    expect(snap?.activeMeetups.map((m) => m.meetupId)).toEqual([meetupId]);
    expect(snap?.zones.find((z) => z.zoneId === library)?.activeMeetupId).toBe(meetupId);
    A.ws.close();
  });

  test("meetup.started, then meetup.ended reach everyone in the space", async () => {
    const [owner, a] = [await mkUser("owner"), await mkUser("an")];
    const spaceId = await mkSpace(owner, [a]);
    const library = await libraryZoneId(spaceId);
    const A = await enter(w, spaceId, a);
    const meetupId = await mkMeetup(spaceId, owner, library, []);
    await bus.publish(meetupEvent("meetup.started", spaceId, meetupId));
    const started = await A.until(() => ofType(A, "meetup:started")[0]);
    expect(started.meetup).toMatchObject({ meetupId, zoneId: library, title: "Họp riêng" });
    await bus.publish(meetupEvent("meetup.ended", spaceId, meetupId));
    const ended = await A.until(() => ofType(A, "meetup:ended")[0]);
    expect(ended).toMatchObject({ meetupId, zoneId: library });
    A.ws.close();
  });

  test("cancelling a live meetup ends it; an event for another space or a cancelled one changes nothing", async () => {
    const [owner, a] = [await mkUser("owner"), await mkUser("an")];
    const spaceId = await mkSpace(owner, [a]);
    const other = await mkSpace(owner, [a]);
    const library = await libraryZoneId(spaceId);
    const meetupId = await mkMeetup(spaceId, owner, library, []);
    const A = await enter(w, spaceId, a);
    await bus.publish(meetupEvent("meetup.started", other, meetupId));
    await deps.db.update(meetups).set({ cancelledAt: clock.now() }).where(eq(meetups.id, meetupId));
    await bus.publish(meetupEvent("meetup.cancelled", spaceId, meetupId));
    const ended = await A.until(() => ofType(A, "meetup:ended")[0]);
    expect(ended.meetupId).toBe(meetupId);
    await bus.publish(meetupEvent("meetup.started", spaceId, meetupId));
    await Bun.sleep(150);
    expect(ofType(A, "meetup:started")).toHaveLength(0);
    A.ws.close();
  });

  test("meetup.reminded sends meetup:starting only to the listed people in the space", async () => {
    const [owner, a, b] = [await mkUser("owner"), await mkUser("an"), await mkUser("binh")];
    const spaceId = await mkSpace(owner, [a, b]);
    const library = await libraryZoneId(spaceId);
    const meetupId = await mkMeetup(spaceId, owner, library, [a]);
    const A = await enter(w, spaceId, a);
    const B = await enter(w, spaceId, b);
    await bus.publish({
      busEventId: Bun.randomUUIDv7(),
      type: "meetup.reminded",
      v: 1,
      t: clock.now().getTime(),
      spaceId,
      data: { meetupId, userIds: [a] },
    });
    const starting = await A.until(() => ofType(A, "meetup:starting")[0]);
    expect(starting.meetup).toMatchObject({ meetupId, zoneId: library, title: "Họp riêng" });
    await Bun.sleep(150);
    expect(ofType(B, "meetup:starting")).toHaveLength(0);
    A.ws.close();
    B.ws.close();
  });
});

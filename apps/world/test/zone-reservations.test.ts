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
import { TICK_MS } from "@xom/core/sim";
import { createDb, runMigrations, schema } from "@xom/db";
import { decodeServerMessage, encodeClientMessage } from "@xom/protocol/codec";
import { type ClientMessage, PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol/realtime";
import {
  cancelMeetup,
  createMeetup,
  createSpace,
  DEFAULT_CONFIG,
  type Deps,
  issueConnectionToken,
  setRsvp,
  updateMeetup,
} from "@xom/services";
import { SQL } from "bun";
import { and, eq } from "drizzle-orm";
import type { WorldConfig } from "#src/config/config.ts";
import { startWorld, type WorldServer } from "#src/server.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_world_test"}_zone_reservations`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const ORIGIN = "http://web.test";
const HOUR_MS = 3_600_000;
const { users, spaceMembers, zones, zoneVisits } = schema;

let deps: Deps;
let world: WorldServer;
let close: () => Promise<void>;
const clock = new FakeClock(new Date("2026-12-03T03:00:00.000Z"));
const eventBus = new MemoryEventBus();

beforeAll(async () => {
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB}`);
  await admin.close();
  const databaseUrl = ADMIN.replace(/\/[^/]*$/, `/${DB}`);
  await runMigrations(databaseUrl);
  const c = createDb(databaseUrl);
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
      baseDir: ".data/test-world-zone-reservations-objects",
      apiOrigin: "http://localhost:3001",
      secret: "world-test-object-secret-123456",
      clock,
    }),
    rateLimiter: new MemoryRateLimiter(clock),
    presenceStore: new MemoryPresenceStore(clock),
    collab: new FakeCollabGateway(),
    eventBus,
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
      databaseUrl,
      port: 0,
      webOrigin: ORIGIN,
      instance: "world-reservations-test",
    } satisfies WorldConfig,
    db: c.db,
    clock,
    media: new FakeMediaProvider(),
    presenceStore: new MemoryPresenceStore(clock),
    userTopic: new MemoryUserTopic(),
    bus: eventBus,
    timers: false,
    logger: { info() {}, warn() {}, error() {} },
    random: () => 0.5,
  });
});

afterAll(async () => {
  for (const c of liveClients) c.ws.close();
  await world?.shutdown();
  await close?.();
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.close();
});

let n = 0;
async function mkUser(label: string): Promise<string> {
  n++;
  const id = Bun.randomUUIDv7();
  await deps.db
    .insert(users)
    .values({ id, handle: `${label}_${n}`, email: `${label}${n}@ex.vn`, displayName: `${label} ${n}` });
  return id;
}

async function mkEnv() {
  const owner = await mkUser("owner");
  const [host, invitee, other] = [await mkUser("host"), await mkUser("invitee"), await mkUser("other")];
  const { spaceId } = await createSpace(deps, owner, {
    name: "Xóm Test",
    templateKey: "club_house",
    visibility: "private",
    description: "",
  });
  await deps.db
    .insert(spaceMembers)
    .values([host, invitee, other].map((userId) => ({ spaceId, userId, role: "member" as const })));
  const [zone] = await deps.db
    .select()
    .from(zones)
    .where(and(eq(zones.spaceId, spaceId), eq(zones.zoneKey, "meeting-a")));
  if (!zone) throw new Error("meeting-a zone missing");
  return { spaceId, host, invitee, other, meeting: zone.id, zoneName: zone.name };
}

type Env = Awaited<ReturnType<typeof mkEnv>>;

function reserve(env: Env, overrides: Partial<Parameters<typeof createMeetup>[3]> = {}, startsInMs = 0) {
  const start = clock.now().getTime() + startsInMs;
  return createMeetup(deps, env.host, env.spaceId, {
    title: "Workshop Git",
    description: "",
    kind: "meeting",
    visibility: "members",
    zoneId: env.meeting,
    reserveZone: true,
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + HOUR_MS).toISOString(),
    rrule: null,
    autoRhythm: null,
    createNotes: false,
    inviteeIds: [],
    ...overrides,
  });
}

const liveClients = new Set<Client>();

class Client {
  readonly msgs: ServerMessage[] = [];
  serverTick = 0;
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
  async until<T>(find: () => T | undefined, timeoutMs = 3000): Promise<T> {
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
  move(dx: number, dy: number) {
    this.send({ type: "avatar:move", tick: this.serverTick + 1, dx, dy });
  }
}

async function enter(env: Pick<Env, "spaceId">, userId: string): Promise<Client> {
  const { connectionToken } = await issueConnectionToken(deps, userId, env.spaceId);
  const url = `ws://localhost:${world.port}/ws?token=${encodeURIComponent(connectionToken)}`;
  const c = await new Promise<Client>((resolve, reject) => {
    const ws = new WebSocket(url, { headers: { origin: ORIGIN } } as never);
    ws.addEventListener(
      "open",
      () => {
        const client = new Client(ws);
        liveClients.add(client);
        resolve(client);
      },
      { once: true },
    );
    ws.addEventListener("error", () => reject(new Error("socket error")), { once: true });
  });
  c.send({ type: "space:join", spaceId: env.spaceId, protocolVersion: PROTOCOL_VERSION });
  await c.waitFor("space:snapshot");
  return c;
}

async function tick(times = 1) {
  for (let i = 0; i < times; i++) {
    await Bun.sleep(6);
    clock.advance(Math.round(TICK_MS));
    world.tickOnce();
    for (const c of liveClients) c.serverTick += 1;
  }
  await Bun.sleep(12);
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

function yOf(c: Client): number {
  const snap = c.of("space:snapshot")[0];
  const shortId = snap?.self.shortId;
  for (let i = c.msgs.length - 1; i >= 0; i--) {
    const m = c.msgs[i];
    if (m?.type === "avatars:delta") {
      const row = m.avatars.find((r) => r[0] === shortId);
      if (row) return row[2];
    }
  }
  return snap?.avatars.find((v) => v.shortId === shortId)?.y ?? 0;
}

async function walkToMeeting(c: Client, done: () => boolean) {
  await drive(c, 0, 1, () => yOf(c) >= 100);
  await drive(c, 1, 0, done);
}

const entered = (c: Client, userId: string, zoneId: string) =>
  c.of("zone:entered").find((m) => m.userId === userId && m.zoneId === zoneId);

const zoneIn = (c: Client, zoneId: string) =>
  c.of("space:snapshot")[0]?.zones.find((z) => z.zoneId === zoneId);

describe("zones reserved by an event (F-CAL-05)", () => {
  test("a reservation stored before the space opens is in the first snapshot", async () => {
    const env = await mkEnv();
    const meetup = await reserve(env);
    const c = await enter(env, env.other);
    expect(zoneIn(c, env.meeting)).toMatchObject({ activeMeetupId: meetup.meetupId, name: env.zoneName });
    expect(c.of("space:snapshot")[0]?.activeMeetups).toMatchObject([
      { meetupId: meetup.meetupId, title: "Workshop Git", zoneId: env.meeting },
    ]);
  });

  test("an event made while the space is open starts and ends on the clock", async () => {
    const env = await mkEnv();
    const c = await enter(env, env.other);
    expect(zoneIn(c, env.meeting)?.activeMeetupId).toBeNull();
    const meetup = await reserve(env, {}, 1_000);
    await Bun.sleep(100);
    await tick();
    expect(c.of("meetup:started")).toHaveLength(0);

    clock.advance(1_000);
    await tick();
    const started = await c.waitFor("meetup:started");
    expect(started.meetup).toMatchObject({ meetupId: meetup.meetupId, title: "Workshop Git" });

    clock.advance(HOUR_MS);
    await tick();
    expect(await c.waitFor("meetup:ended")).toMatchObject({
      meetupId: meetup.meetupId,
      zoneId: env.meeting,
    });
  });

  test("renaming a live event announces it again and cancelling ends it", async () => {
    const env = await mkEnv();
    const c = await enter(env, env.other);
    const meetup = await reserve(env);
    await c.waitFor("meetup:started");
    await updateMeetup(deps, env.host, meetup.meetupId, { title: "Workshop Bun" });
    await c.waitFor("meetup:started", (m) => m.meetup.title === "Workshop Bun");
    await cancelMeetup(deps, env.host, meetup.meetupId);
    await c.waitFor("meetup:ended", (m) => m.meetupId === meetup.meetupId);
  });

  test("a private event lets an invitee in and stops everyone else until they are invited", async () => {
    const env = await mkEnv();
    const meetup = await reserve(env, { visibility: "invited", inviteeIds: [env.invitee] });
    const other = await enter(env, env.other);
    await walkToMeeting(other, () => other.of("zone:blocked").length > 0);
    expect(other.of("zone:blocked")[0]).toMatchObject({
      zoneId: env.meeting,
      reason: "reserved",
      canKnock: false,
    });
    for (let i = 0; i < 20; i++) {
      other.move(1, 0);
      await tick();
    }
    expect(entered(other, env.other, env.meeting)).toBeUndefined();

    const invitee = await enter(env, env.invitee);
    await walkToMeeting(invitee, () => entered(invitee, env.invitee, env.meeting) !== undefined);
    await invitee.waitFor(
      "presence:changed",
      (m) => m.userId === env.invitee && m.presence.activity === "in_meetup",
    );
    expect(entered(invitee, env.invitee, env.meeting)?.via).toBe("meetup_guest");
    await world.flush();
    const visits = await deps.db.select().from(zoneVisits).where(eq(zoneVisits.zoneId, env.meeting));
    expect(visits.map((v) => v.userId)).toEqual([env.invitee]);

    await updateMeetup(deps, env.host, meetup.meetupId, { inviteeIds: [env.invitee, env.other] });
    await Bun.sleep(100);
    await drive(other, 1, 0, () => entered(other, env.other, env.meeting) !== undefined);
  });

  test("answering yes to a members event opens its locked room without a restart", async () => {
    const env = await mkEnv();
    const meetup = await reserve(env);
    const host = await enter(env, env.host);
    await walkToMeeting(host, () => entered(host, env.host, env.meeting) !== undefined);
    host.send({ type: "zone:lock", clientMsgId: Bun.randomUUIDv7() });
    await host.waitFor("zone:locked");

    const other = await enter(env, env.other);
    await walkToMeeting(other, () => other.of("zone:blocked").length > 0);
    expect(other.of("zone:blocked")[0]).toMatchObject({ zoneId: env.meeting, reason: "locked" });

    await setRsvp(deps, env.other, meetup.meetupId, { answer: "yes" });
    await other.waitFor("meetup:rsvp_changed", (m) => m.counts.yes === 1);
    await Bun.sleep(100);
    await drive(other, 1, 0, () => entered(other, env.other, env.meeting) !== undefined);
    expect(entered(other, env.other, env.meeting)?.via).toBe("meetup_guest");
    expect(host.of("meetup:started")).toHaveLength(0);
  });

  test("people who may not view a private event get no title or host, live edits included", async () => {
    const env = await mkEnv();
    const meetup = await reserve(env, { visibility: "invited", inviteeIds: [env.invitee] });
    const generic = {
      meetupId: meetup.meetupId,
      title: null,
      hostId: null,
      zoneId: env.meeting,
      startsAt: Date.parse(meetup.startsAt),
      endsAt: Date.parse(meetup.endsAt),
    };
    const full = { ...generic, title: "Workshop Git", hostId: env.host };
    const other = await enter(env, env.other);
    const invitee = await enter(env, env.invitee);
    expect(other.of("space:snapshot")[0]?.activeMeetups).toEqual([generic]);
    expect(invitee.of("space:snapshot")[0]?.activeMeetups).toEqual([full]);

    await updateMeetup(deps, env.host, meetup.meetupId, { inviteeIds: [env.other] });
    expect((await other.waitFor("meetup:started")).meetup).toEqual(full);
    expect((await invitee.waitFor("meetup:started")).meetup).toEqual(generic);

    await updateMeetup(deps, env.host, meetup.meetupId, { title: "Workshop Bun" });
    await other.waitFor("meetup:started", (m) => m.meetup.title === "Workshop Bun");
    expect(invitee.of("meetup:started")).toHaveLength(1);

    const again = await enter(env, env.invitee);
    expect(again.of("space:snapshot")[0]).toMatchObject({
      self: { resumed: true },
      activeMeetups: [generic],
    });
  });

  test("a role change during a private event changes what the person sees", async () => {
    const env = await mkEnv();
    await reserve(env, { visibility: "invited" });
    const c = await enter(env, env.other);
    const setRole = async (role: "admin" | "member") => {
      await deps.db
        .update(spaceMembers)
        .set({ role })
        .where(and(eq(spaceMembers.spaceId, env.spaceId), eq(spaceMembers.userId, env.other)));
      await world.recheckMembership();
    };
    expect(c.of("space:snapshot")[0]?.activeMeetups).toMatchObject([{ title: null, hostId: null }]);
    await setRole("admin");
    await c.waitFor("meetup:started", (m) => m.meetup.title === "Workshop Git");
    await setRole("member");
    await c.waitFor("meetup:started", (m) => m.meetup.title === null && m.meetup.hostId === null);
  });
});

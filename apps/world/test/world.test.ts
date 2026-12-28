/**
 * Real Postgres (database `${TEST_DB_NAME ?? "xom_world_test"}_world`, recreated each run and dropped when the suite ends) and a real
 * Bun.serve on port 0. Time is a FakeClock and the tick loop is driven by hand (`tickOnce`), so nothing sleeps for
 * game time; the only real waits are a few ms for loopback frames to be handled.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  MemoryRewardCapStore,
  MemoryUserTopic,
  randomIds,
} from "@xom/adapters";
import type { UserTopicMessage } from "@xom/core/ports/user-topic";
import { JOIN_TIMEOUT_MS } from "@xom/core/rules";
import {
  AutoWalk,
  builtInDoorGates,
  createMap,
  pathContext,
  TICK_MS,
  TILE_PX,
  templateMap,
} from "@xom/core/sim";
import { createDb, runMigrations, schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { decodeServerMessage, encodeClientMessage, encodeMessage } from "@xom/protocol/codec";
import { type ClientMessage, PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol/realtime";
import {
  adjustWallet,
  applyCappedReward,
  closeStaleZoneVisits,
  contributeToFund,
  createSpace,
  DEFAULT_CONFIG,
  type Deps,
  grantReward,
  issueConnectionToken,
  loadSpaceMap,
  publishSpaceLevelChanges,
  purchaseSpaceItem,
  type QueuedFact,
  startFundPublication,
  touchOpenZoneVisits,
  writeFactBatch,
} from "@xom/services";
import { SQL } from "bun";
import { and, eq, isNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import type { WorldConfig } from "#src/config/config.ts";
import { startWorld, type WorldServer } from "#src/server.ts";

const DB = process.env.TEST_DATABASE_NAME ?? `${process.env.TEST_DB_NAME ?? "xom_world_test"}_world`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const ORIGIN = "http://web.test";
const {
  users,
  spaceMembers,
  zones,
  chatMessages,
  zoneVisits,
  userSettings,
  connectionTokens,
  notifications,
} = schema;

let deps: Deps;
let world: WorldServer;
let close: () => Promise<void>;
const clock = new FakeClock(new Date("2026-10-18T03:00:00.000Z"));
const presenceStore = new MemoryPresenceStore(clock);
class TrackingUserTopic extends MemoryUserTopic {
  publishCount = 0;

  override async publish(userId: string, message: UserTopicMessage): Promise<void> {
    this.publishCount++;
    await super.publish(userId, message);
  }
}
const worldTopic = new TrackingUserTopic();
const quiet = { info() {}, warn() {}, error() {} };
const eventBus = new MemoryEventBus();
let onWorldPublish: ((busEvent: BusEvent, publish: () => Promise<void>) => Promise<void>) | undefined;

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
    media: new FakeMediaProvider(),
    identity: new FakeIdentityProvider(),
    signer: EddsaTokenSigner.ephemeral(clock),
    objectStore: new DiskObjectStore({
      baseDir: ".data/test-world-objects",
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
  let seed = 7;
  world = await startWorld({
    config: {
      appEnv: "test",
      databaseUrl: url,
      port: 0,
      webOrigin: ORIGIN,
      instance: "world-test",
    } satisfies WorldConfig,
    db: c.db,
    clock,
    media: new FakeMediaProvider(),
    presenceStore,
    userTopic: worldTopic,
    timers: false,
    logger: quiet,
    bus: {
      async publish(busEvent, options) {
        const publish = () => eventBus.publish(busEvent, options);
        await (onWorldPublish ? onWorldPublish(busEvent, publish) : publish());
      },
      subscribe: (subscription, handler) => eventBus.subscribe(subscription, handler),
    },
    random: () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    },
  });
});

afterAll(async () => {
  await world?.shutdown();
  await close?.();
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.close();
});

// ---------- helpers ----------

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
  owner: string;
  a: string;
  b: string;
  meeting: string;
  library: string;
}

/** A fresh space with two extra members; its `zones` rows come from `createSpace`. */
async function mkEnv(): Promise<Env> {
  const owner = await mkUser("owner");
  const [a, b] = [await mkUser("an"), await mkUser("minh")];
  const space = await createSpace(deps, owner, {
    name: "Xóm Test",
    // club_house still uses the shared test map; team_office has its own real map
    templateKey: "club_house",
    visibility: "private",
    description: "",
  });
  await deps.db.insert(spaceMembers).values([
    { spaceId: space.spaceId, userId: a, role: "member" },
    { spaceId: space.spaceId, userId: b, role: "member" },
  ]);
  // `createSpace` itself writes the `zones` rows (spec/06); read them back by key
  const rows = await deps.db.select().from(zones).where(eq(zones.spaceId, space.spaceId));
  const idOf = (key: string) => {
    const row = rows.find((r) => r.zoneKey === key);
    if (!row) throw new Error(`createSpace did not create zone ${key}`);
    return row.id;
  };
  const meeting = idOf("meeting-a");
  const library = idOf("library");
  return { spaceId: space.spaceId, owner, a, b, meeting, library };
}

const wsUrl = (token: string) => `ws://localhost:${world.port}/ws?token=${encodeURIComponent(token)}`;

const liveClients = new Set<Client>();

class Client {
  readonly msgs: ServerMessage[] = [];
  closed: { code: number; reason: string } | null = null;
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
    ws.addEventListener("close", (ev) => {
      this.closed = { code: ev.code, reason: ev.reason };
    });
  }
  send(msg: ClientMessage) {
    this.ws.send(encodeClientMessage(msg) as Uint8Array<ArrayBuffer>);
  }
  raw(bytes: Uint8Array | string) {
    this.ws.send(bytes as string | Uint8Array<ArrayBuffer>);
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
  async waitClosed(timeoutMs = 2000) {
    return this.until(() => this.closed ?? undefined, timeoutMs);
  }
  /** Last known position of `shortId`: newest delta, else the join snapshot. */
  pos(shortId: number): { x: number; y: number } | undefined {
    for (let i = this.msgs.length - 1; i >= 0; i--) {
      const m = this.msgs[i];
      if (m?.type === "avatars:delta") {
        const row = m.avatars.find((r) => r[0] === shortId);
        if (row) return { x: row[1], y: row[2] };
      }
      if (m?.type === "space:snapshot") {
        const a = m.avatars.find((v) => v.shortId === shortId);
        if (a) return { x: a.x, y: a.y };
      }
    }
    return undefined;
  }
  move(dx: number, dy: number) {
    this.send({ type: "avatar:move", tick: this.serverTick + 1, dx, dy });
  }
}

function openSocket(url: string, origin: string | null = ORIGIN): Promise<Client> {
  return new Promise((resolve, reject) => {
    const ws = origin === null ? new WebSocket(url) : new WebSocket(url, { headers: { origin } } as never);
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
}

/** Token + connect + `space:join` + wait for the snapshot. */
async function enter(env: Pick<Env, "spaceId">, userId: string): Promise<Client> {
  const { connectionToken } = await issueConnectionToken(deps, userId, env.spaceId);
  const c = await openSocket(wsUrl(connectionToken));
  c.send({ type: "space:join", spaceId: env.spaceId, protocolVersion: PROTOCOL_VERSION });
  const snap = await c.waitFor("space:snapshot");
  c.shortId = snap.self.shortId;
  return c;
}

async function enterOn(target: WorldServer, env: Pick<Env, "spaceId">, userId: string): Promise<Client> {
  const { connectionToken } = await issueConnectionToken(deps, userId, env.spaceId);
  const c = await openSocket(`ws://localhost:${target.port}/ws?token=${encodeURIComponent(connectionToken)}`);
  c.send({ type: "space:join", spaceId: env.spaceId, protocolVersion: PROTOCOL_VERSION });
  const snap = await c.waitFor("space:snapshot");
  c.shortId = snap.self.shortId;
  return c;
}

/** Status of a WebSocket upgrade attempt that the server refuses (101 cannot be read through fetch). */
async function refusedStatus(token: string | null, origin: string | null = ORIGIN): Promise<number> {
  const headers: Record<string, string> = {
    upgrade: "websocket",
    connection: "Upgrade",
    "sec-websocket-key": "dGhlIHNhbXBsZSBub25jZQ==",
    "sec-websocket-version": "13",
  };
  if (origin !== null) headers.origin = origin;
  const q = token === null ? "" : `?token=${encodeURIComponent(token)}`;
  const res = await fetch(`http://localhost:${world.port}/ws${q}`, { headers });
  return res.status;
}

/** Advance one tick of game time on every space and give frames time to arrive. */
async function tick(times = 1) {
  for (let i = 0; i < times; i++) {
    await settle(6);
    clock.advance(Math.round(TICK_MS));
    world.tickOnce();
    for (const c of liveClients) c.serverTick += 1;
  }
  await settle();
}

/** Hold (dx, dy) on `c` tick by tick until `done()` is true. */
async function drive(c: Client, dx: number, dy: number, done: () => boolean, maxTicks = 120) {
  for (let i = 0; i < maxTicks && !done(); i++) {
    c.move(dx, dy);
    await tick();
  }
  c.move(0, 0);
  await tick();
  expect(done()).toBe(true);
}

const cid = () => crypto.randomUUID();

function areaUnlocked(spaceId: string, areaKey: string, questId: string | null = null) {
  return {
    type: "area.unlocked",
    busEventId: Bun.randomUUIDv7(),
    v: 1,
    t: clock.now().getTime(),
    spaceId,
    data: { areaKey, questId },
  } satisfies BusEvent;
}

async function startResidentWorld() {
  const owner = await mkUser("npc_owner");
  const peer = await mkUser("npc_peer");
  const space = await createSpace(deps, owner, {
    name: "NPC test",
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  const { spaceId } = space;
  await deps.db.insert(spaceMembers).values({ spaceId, userId: peer, role: "member" });
  const target = await startWorld({
    config: {
      appEnv: "test",
      databaseUrl: "",
      port: 0,
      webOrigin: ORIGIN,
      instance: "world-npc",
      npcSpaces: new Set(["*"]),
    },
    db: deps.db,
    clock,
    media: new FakeMediaProvider(),
    presenceStore: new MemoryPresenceStore(clock),
    bus: new MemoryEventBus(),
    userTopic: new MemoryUserTopic(),
    timers: false,
    logger: quiet,
    random: () => 0.5,
    npcAssistant: async ({ text, execute }) => {
      if (text === "music" && execute) {
        const playlist = JSON.parse((await execute("get_radio_playlist", {})).content);
        const proposal = await execute("play_radio_track", { trackId: playlist.tracks[0].trackId });
        return { type: "text", text: proposal.content };
      }
      if (text !== "directions" || !execute) return { type: "text", text: "private reply" };
      const rooms = (await execute("get_rooms", {})).content;
      const pantry = (JSON.parse(rooms) as { roomId: string; mapKey: string }[]).find(
        (room) => room.mapKey === "pantry",
      );
      if (!pantry) return { type: "text", text: "private reply" };
      const movement = await execute("go_to_place", { roomId: pantry.roomId });
      return { type: "text", text: movement.content };
    },
  });
  return { owner, peer, space, spaceId, target };
}

test("World applies a private Radio proposal only once after the resident arrives", async () => {
  const { owner, peer, space, target } = await startResidentWorld();
  const clients: Client[] = [];
  try {
    const a = await enterOn(target, space, owner);
    clients.push(a);
    const b = await enterOn(target, space, peer);
    clients.push(b);
    a.send({ type: "npc:request", requestId: cid(), request: { action: "chat", text: "music" } });
    const { reply } = await a.waitFor("npc:replied");
    if (!reply.radio) throw new Error("Missing Radio proposal");
    const request = { action: "radio_confirm", proposalId: reply.radio.proposalId } as const;
    b.send({ type: "npc:request", requestId: cid(), request });
    expect((await b.waitFor("npc:replied")).error).toBeTruthy();
    const requestId = cid();
    a.send({ type: "npc:request", requestId, request });
    await settle();
    expect(b.of("item:state_changed")).toHaveLength(0);
    for (let i = 0; i < Math.floor(40000 / TICK_MS); i++) {
      clock.advance(Math.round(TICK_MS));
      target.tickOnce();
    }
    const result = await a.waitFor("npc:replied", (m) => m.requestId === requestId);
    expect(result.reply.text).toBe(`Đang phát ${reply.radio.title}.`);
    expect(await b.waitFor("item:state_changed")).toMatchObject({
      byUserId: owner,
      state: { playing: true },
    });
    const replay = cid();
    a.send({ type: "npc:request", requestId: replay, request });
    expect((await a.waitFor("npc:replied", (m) => m.requestId === replay)).error).toBeTruthy();
    expect(b.of("item:state_changed")).toHaveLength(1);
  } finally {
    for (const client of clients) {
      liveClients.delete(client);
      client.ws.close();
    }
    await target.shutdown();
  }
});

test("World shares the NPC avatar but keeps replies, directions and history private", async () => {
  const { owner, peer, space, spaceId, target } = await startResidentWorld();
  const clients: Client[] = [];
  const ask = async (client: Client, request: Extract<ClientMessage, { type: "npc:request" }>["request"]) => {
    const requestId = cid();
    client.send({ type: "npc:request", requestId, request });
    const response = await client.waitFor("npc:replied", (message) => message.requestId === requestId);
    expect(response.error).toBeUndefined();
    return response.reply;
  };
  try {
    const a = await enterOn(target, space, owner);
    clients.push(a);
    const b = await enterOn(target, space, peer);
    clients.push(b);
    const npc = await a.waitFor("npc:state");
    expect(npc.npcKey).toBe("may");
    expect(npc.status).toBe("idle");
    expect((await b.waitFor("npc:state")).userId).toBe(npc.userId);
    const residentStates = a.of("npc:state");
    expect(new Set(residentStates.map((state) => state.npcKey))).toEqual(new Set(["may", "an", "muc"]));
    const anState = residentStates.find((state) => state.npcKey === "an");
    const mucState = residentStates.find((state) => state.npcKey === "muc");
    expect(anState).toBeDefined();
    expect(mucState).toBeDefined();
    const snapshots: Extract<ServerMessage, { type: "space:snapshot" }>[] = [];
    for (const client of clients) {
      const snapshot = await client.waitFor("space:snapshot");
      expect(snapshot.avatars.find((av) => av.userId === npc.userId)?.displayName).toBe("Mây");
      expect(
        snapshot.avatars.filter((av) => [npc.userId, anState?.userId, mucState?.userId].includes(av.userId)),
      ).toHaveLength(3);
      snapshots.push(snapshot);
    }
    const snapshot = snapshots[0];
    const an = snapshot?.avatars.find((av) => av.userId === anState?.userId);
    const muc = snapshot?.avatars.find((av) => av.userId === mucState?.userId);
    const focus = snapshot?.zones.find((zone) => zone.mapKey === "focus");
    expect(an).toMatchObject({ x: 1008, y: 86 });
    expect(muc?.zoneId).toBe(focus?.zoneId);
    expect(await deps.db.select().from(spaceMembers).where(eq(spaceMembers.spaceId, spaceId))).toHaveLength(
      2,
    );
    expect((await ask(a, { action: "talk" })).history).toEqual([]);
    const answer = await ask(a, { action: "chat", text: "private question" });
    expect(answer.text).toBe("private reply");
    expect(answer.history?.map((line) => line.content)).toEqual(["private question", "private reply"]);
    await ask(a, { action: "cancel" });
    const separate = await ask(b, { action: "talk" });
    expect(separate.history).toEqual([]);
    expect(separate.remaining).toBe(20);
    await ask(b, { action: "cancel" });
    const directions = await ask(a, { action: "chat", text: "directions" });
    expect(directions.text).toBe("Tớ sẽ đi đến phòng đó.");
    expect(directions.remaining).toBe(18);
    expect(b.of("npc:replied")).toHaveLength(2);
    expect(a.of("npc:replied")).toHaveLength(4);
    await target.flush();
    const npcVisits = await deps.db.select().from(zoneVisits).where(eq(zoneVisits.spaceId, spaceId));
    expect(
      npcVisits.some((visit) => [npc.userId, anState?.userId, mucState?.userId].includes(visit.userId)),
    ).toBe(false);
    const club = await createSpace(deps, owner, {
      name: "NPC club",
      templateKey: "club_house",
      visibility: "private",
      description: "",
    });
    const visitor = await enterOn(target, club, owner);
    clients.push(visitor);
    expect((await visitor.waitFor("npc:state")).userId).not.toBe(npc.userId);
    expect((await ask(visitor, { action: "talk" })).history).toEqual([]);
  } finally {
    for (const client of clients) {
      liveClients.delete(client);
      client.ws.close();
    }
    await target.shutdown();
  }
});

async function tennisTable() {
  const owner = await mkUser("tennis_owner");
  const member = await mkUser("tennis_member");
  const space = await createSpace(deps, owner, {
    name: "Table tennis",
    templateKey: "team_office",
    visibility: "private",
    description: "",
  });
  await deps.db.insert(spaceMembers).values({ spaceId: space.spaceId, userId: member, role: "member" });
  const a = await enter(space, owner);
  const b = await enter(space, member);
  liveClients.add(a);
  liveClients.add(b);
  const map = createMap(templateMap("team_office"));
  const guards = builtInDoorGates(map, () => ({ allow: true }));
  const approach = async (client: Client, y: number) => {
    const walk = new AutoWalk({
      position: () => client.pos(client.shortId) ?? null,
      context: () =>
        pathContext({
          map,
          gates: guards,
          subject: { ...(client.pos(client.shortId) ?? { x: 0, y: 0 }), zoneId: null },
          entry: () => ({ allow: true }),
          now: clock.now().getTime(),
        }),
    });
    expect(walk.walkTo({ x: 208, y })).toBe(true);
    for (let i = 0; i < 220 && walk.walking; i++) {
      const { dx, dy } = walk.next();
      client.move(dx, dy);
      await tick();
    }
    expect(Math.abs((client.pos(client.shortId)?.y ?? 0) - y)).toBeLessThan(10);
  };

  return { space, owner, member, a, b, approach };
}

test("two WebSocket clients can reach the pantry table, reconnect and release it", async () => {
  const { space, owner, member, a, b, approach } = await tennisTable();
  let resumed: Client | undefined;
  try {
    const join = { type: "table_tennis:join", tableKey: "pantry-table-tennis" } as const;
    a.send(join);
    await a.waitFor("message:rejected", (msg) => msg.refType === join.type && msg.code === "forbidden");
    await approach(a, 966);
    await approach(b, 1076);
    a.send(join);
    const waiting = await a.waitFor("table_tennis:state", (msg) => msg.match?.phase === "waiting");
    if (!waiting.match) throw new Error("The table did not reserve the first seat");
    b.send(join);
    const started = await b.waitFor("table_tennis:state", (msg) => msg.match?.phase === "serve");
    expect(started.match).toMatchObject({
      matchId: waiting.match.matchId,
      north: { userId: owner },
      south: { userId: member },
    });
    expect((await a.waitFor("table_tennis:state", (msg) => msg.match?.phase === "serve")).match).toEqual(
      started.match,
    );
    a.ws.close();
    await b.waitFor("table_tennis:state", (msg) => msg.match?.phase === "paused");
    resumed = await enter(space, owner);
    const restored = await resumed.waitFor("table_tennis:state", (msg) => msg.match?.phase === "serve");
    const matchId = restored.match?.matchId;
    if (!matchId) throw new Error("The match did not resume");
    expect(matchId).toBe(waiting.match.matchId);
    clock.advance(700);
    resumed.send({ type: "table_tennis:swing", matchId, spin: 0 });
    const served = await b.waitFor("table_tennis:state", (msg) => msg.match?.phase === "playing");
    expect(served.match).toMatchObject({ north: { swingSeq: 1 }, rally: 0, lastShot: "normal" });
    resumed.send({ type: "table_tennis:leave", matchId });
    await b.waitFor(
      "table_tennis:state",
      (msg) => msg.match?.phase === "ended" && msg.match.departed === "north",
    );
  } finally {
    liveClients.delete(a);
    liveClients.delete(b);
    a.ws.close();
    b.ws.close();
    resumed?.ws.close();
  }
});

test("table tennis spectators share live ticks without seat, control or cross-space access", async () => {
  const { space, a, b, approach } = await tennisTable();
  const clients = [a, b];
  const tableKey = "pantry-table-tennis";
  const watch = { type: "table_tennis:watch", tableKey } as const;
  const join = { type: "table_tennis:join", tableKey } as const;
  const state = "table_tennis:spectator_state";
  const ended = "table_tennis:watch_ended";
  const add = async (userId: string) => {
    const client = await enter(space, userId);
    clients.push(client);
    return client;
  };
  try {
    await approach(a, 966);
    await approach(b, 1076);
    a.send(join);
    await a.waitFor("table_tennis:state", (m) => m.match?.phase === "waiting");
    const ids = await Promise.all(Array.from({ length: 9 }, () => mkUser("viewer")));
    await deps.db
      .insert(spaceMembers)
      .values(ids.map((userId) => ({ spaceId: space.spaceId, userId, role: "member" as const })));
    const viewers = await Promise.all(ids.slice(0, 8).map(add));
    const first = viewers[0]!;
    const ninth = await add(ids[8]!);
    ninth.send(watch);
    await ninth.waitFor("message:rejected", (m) => m.code === "not_found");
    b.send(join);
    const matchId = (await a.waitFor("table_tennis:state", (m) => m.match?.phase === "serve")).match!.matchId;
    await first.waitFor("table_tennis:tables_changed", (m) => m.tableKeys.includes(tableKey));
    a.send(watch);
    await a.waitFor("message:rejected", (m) => m.refType === watch.type && m.code === "conflict");
    const other = await mkEnv();
    const outsider = await enter(other, other.a);
    clients.push(outsider);
    outsider.raw(encodeMessage({ ...watch, spaceId: space.spaceId }));
    await outsider.waitFor("message:rejected", (m) => m.code === "not_found");
    const { connectionToken } = await issueConnectionToken(deps, other.a, other.spaceId);
    const unjoined = await openSocket(wsUrl(connectionToken));
    clients.push(unjoined);
    unjoined.send(watch);
    await unjoined.waitFor("message:rejected", (m) => m.code === "not_joined");
    unjoined.ws.close();
    clock.advance(700);
    a.send({ type: "table_tennis:swing", matchId, spin: 0 });
    await b.waitFor("table_tennis:state", (m) => m.match?.phase === "playing");
    const measure = async (count: number) => {
      const work: number[] = [];
      for (let i = 0; i < 60; i++) {
        clock.advance(Math.round(TICK_MS));
        const start = performance.now();
        world.tickOnce();
        work.push(performance.now() - start);
        await Bun.sleep(1);
      }
      work.sort((x, y) => x - y);
      const max = work.at(-1)!;
      console.info("World tick work (ms)", {
        spectators: count,
        samples: work.length,
        p50: work[29],
        p95: work[56],
        max,
        budget: TICK_MS,
      });
      expect(max).toBeLessThan(TICK_MS);
    };
    await measure(0);
    await Promise.all(
      viewers.map(async (c) => {
        expect(c.of(state)).toHaveLength(0);
        c.send(watch);
        const { match } = await c.waitFor(state);
        expect(match).toMatchObject({ matchId, phase: "playing" });
        expect(match.north.name).toStartWith("tennis_owner");
        expect(match.south.name).toStartWith("tennis_member");
        for (const paddle of [match.north, match.south]) {
          expect(paddle).not.toHaveProperty("ready");
          expect(paddle).not.toHaveProperty("userId");
        }
      }),
    );
    for (let i = 0; i < 4; i++) first.send(watch);
    await first.waitFor("message:rejected", (m) => m.code === "rate_limited");
    await first.until(() => first.of(state).length === 4 || undefined);
    ninth.send(watch);
    await ninth.waitFor("message:rejected", (m) => m.code === "conflict");
    first.send(join);
    first.send({ type: "table_tennis:aim", matchId, x: 0 });
    clock.advance(700);
    first.send({ type: "table_tennis:swing", matchId, spin: 1 });
    first.send({ type: "table_tennis:leave", matchId });
    first.send({ type: "table_tennis:rematch", matchId });
    first.send({ type: "connection:ping", clientT: 99 });
    await first.waitFor("connection:pong");
    expect(first.of("message:rejected").map((m) => m.code)).toEqual(["rate_limited"]);
    await measure(8);
    await Promise.all(
      viewers.map(async (c) => {
        const expected = c === first ? 64 : 61;
        await c.until(() => c.of(state).length >= expected || undefined);
        expect(c.of(state)).toHaveLength(expected);
        expect(c.of("table_tennis:state")).toHaveLength(0);
        expect(c.of(state).at(-1)?.match).toMatchObject({
          matchId,
          phase: "playing",
          north: { x: 500, score: 0, swingSeq: 1 },
          south: { x: 500, score: 0, swingSeq: 0 },
        });
      }),
    );
    expect(ninth.of(state)).toHaveLength(0);
    expect(outsider.of(state)).toHaveLength(0);
    first.ws.close();
    await first.waitClosed();
    ninth.send(watch);
    await ninth.waitFor(state);
    const resumed = await add(ids[0]!);
    await tick();
    expect(resumed.of(state)).toHaveLength(0);
    ninth.send({ type: "table_tennis:unwatch", tableKey });
    await ninth.waitFor(ended);
    resumed.send(watch);
    await resumed.waitFor(state);
    await deps.db
      .delete(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, space.spaceId), eq(spaceMembers.userId, ids[0]!)));
    resumed.send(watch);
    await resumed.waitFor("message:rejected", (m) => m.code === "forbidden");
    await resumed.waitFor(ended);
    await world.recheckMembership();
    await resumed.waitClosed();
    a.ws.close();
    await viewers[1]!.waitFor(state, (m) => m.match.phase === "paused");
    b.send({ type: "table_tennis:leave", matchId });
    await Promise.all(viewers.slice(1).map((c) => c.waitFor(ended)));
    expect(ninth.of(ended)).toHaveLength(1);
  } finally {
    for (const c of clients) {
      liveClients.delete(c);
      c.ws.close();
    }
  }
});

test("spectators see the winning point and must opt in again after a rematch", async () => {
  const { space, a, b, approach } = await tennisTable();
  const userId = await mkUser("fan");
  await deps.db.insert(spaceMembers).values({ userId, spaceId: space.spaceId, role: "member" });
  const viewer = await enter(space, userId);
  const tableKey = "pantry-table-tennis";
  const join = { type: "table_tennis:join", tableKey } as const;
  const watch = { type: "table_tennis:watch", tableKey } as const;
  const state = "table_tennis:spectator_state";
  try {
    await approach(a, 966);
    await approach(b, 1076);
    a.send(join);
    await a.waitFor("table_tennis:state", (m) => m.match?.phase === "waiting");
    b.send(join);
    const matchId = (await b.waitFor("table_tennis:state", (m) => m.match?.phase === "serve")).match!.matchId;
    b.send({ type: "table_tennis:aim", matchId, x: 120 });
    viewer.send(watch);
    await viewer.waitFor(state);
    for (let i = 0; i < 3000 && viewer.of(state).at(-1)?.match.phase !== "result"; i += 30) {
      if (i % 300 === 0) for (const c of [a, b, viewer]) c.send({ type: "connection:ping", clientT: i + 1 });
      await Bun.sleep(3);
      for (let j = 0; j < 30; j++) {
        clock.advance(Math.round(TICK_MS));
        world.tickOnce();
      }
      await Bun.sleep(3);
    }
    const { match } = await viewer.waitFor(state, (m) => m.match.phase === "result");
    expect(match.winner && match[match.winner].score).toBe(7);
    const rematch = { type: "table_tennis:rematch", matchId } as const;
    viewer.send(rematch);
    a.send(rematch);
    await b.waitFor("table_tennis:state", (m) => m.match?.north?.ready === true);
    expect(viewer.of("table_tennis:watch_ended")).toHaveLength(0);
    b.send(rematch);
    await viewer.waitFor("table_tennis:watch_ended");
    await tick();
    expect(viewer.of(state).every((m) => m.match.matchId === matchId)).toBe(true);
    viewer.send(watch);
    await viewer.waitFor(state, (m) => m.match.matchId !== matchId && m.match.phase === "serve");
    viewer.send({ type: "space:leave" });
    await viewer.until(() => viewer.of("table_tennis:watch_ended")[1]);
  } finally {
    for (const c of [a, b, viewer]) {
      liveClients.delete(c);
      c.ws.close();
    }
  }
}, 20000);

// ---------- tests ----------

describe("health and config", () => {
  test("GET /health answers 200 JSON", async () => {
    const res = await fetch(`http://localhost:${world.port}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });
  test("loadConfig fails closed", async () => {
    const { loadConfig } = await import("#src/config/config.ts");
    const ok = { DATABASE_URL: "postgres://x/y", WEB_ORIGIN: "https://xom.app" };
    expect(loadConfig(ok)).toMatchObject({
      appEnv: "production",
      port: 3002,
      webOrigin: "https://xom.app",
      instance: "world-1",
    });
    expect(loadConfig({ ...ok, WORLD_INSTANCE: "world-7" }).instance).toBe("world-7");
    expect(() => loadConfig({ ...ok, WEB_ORIGIN: undefined })).toThrow(/WEB_ORIGIN/);
    expect(() => loadConfig({ ...ok, DATABASE_URL: undefined })).toThrow(/DATABASE_URL/);
    expect(() => loadConfig({ ...ok, WEB_ORIGIN: "http://xom.app" })).toThrow(/https/);
    expect(() => loadConfig({ ...ok, WEB_ORIGIN: "https://xom.app/" })).toThrow(/exact origin/);
    expect(() => loadConfig({ ...ok, WEB_ORIGIN: "https://*.xom.app" })).toThrow();
    expect(() => loadConfig({ ...ok, WORLD_PORT: "abc" })).toThrow(/WORLD_PORT/);
    expect(() => loadConfig({ ...ok, APP_ENV: "staging" })).toThrow(/APP_ENV/);
    expect(loadConfig({ ...ok, APP_ENV: "dev", WEB_ORIGIN: "http://localhost:3000" }).appEnv).toBe("dev");
  });
});

describe("zones created with the space", () => {
  test("every map zone has a zones row, so entering one is persisted", async () => {
    const env = await mkEnv();
    const rows = await deps.db.select().from(zones).where(eq(zones.spaceId, env.spaceId));
    expect(rows.map((r) => r.zoneKey).sort()).toEqual(
      templateMap("club_house")
        .zones.map((z) => z.mapKey)
        .sort(),
    );
    const { persistedZoneIds } = await loadSpaceMap(deps, env.spaceId);
    expect([...persistedZoneIds].sort()).toEqual(rows.map((r) => r.id).sort());
  });
});

describe("two members in one space", () => {
  test("the coffee radio checks distance, broadcasts server state and includes it on reconnect", async () => {
    const env = await mkEnv();
    const [radio] = await deps.db
      .insert(schema.spaceItems)
      .values({
        spaceId: env.spaceId,
        zoneId: env.meeting,
        itemKey: "radio",
        tx: 14,
        ty: 3,
        builtin: true,
        templateObjectKey: "pantry-radio",
      })
      .returning({ id: schema.spaceItems.id });
    if (!radio) throw new Error("Could not install test radio");
    const a = await enter(env, env.a);
    const b = await enter(env, env.b);
    let rejoined: Client | undefined;
    try {
      const request = {
        type: "item:set_state" as const,
        spaceItemId: radio.id,
        state: {
          function: "radio" as const,
          stationKey: "fake_station",
          playing: true,
          startedAt: 0,
          volume: 5,
          playlistRevision: "00000000000000000000000000000000",
        },
      };
      const remote = cid();
      a.send({ ...request, clientMsgId: remote });
      const rejected = await a.waitFor("message:rejected", (m) => m.clientMsgId === remote);
      expect(rejected.code).toBe("forbidden");
      await drive(a, 0, 1, () => (a.pos(a.shortId)?.y ?? 0) >= 100);
      await drive(a, 1, 0, () => a.of("zone:entered").some((m) => m.userId === env.a));
      const clientMsgId = cid();
      a.send({ ...request, clientMsgId });
      const changed = await b.waitFor("item:state_changed", (m) => m.spaceItemId === radio.id);
      expect(changed.state).toEqual({
        function: "radio",
        stationKey: "coffee_lofi",
        startedAt: changed.t,
        playing: true,
        volume: 100,
        playlistRevision: expect.stringMatching(/^[a-f0-9]{32}$/),
      });
      expect(changed.state).not.toMatchObject({ playlistRevision: request.state.playlistRevision });
      await a.waitFor("message:acked", (m) => m.clientMsgId === clientMsgId);
      a.send({ ...request, clientMsgId });
      await a.until(
        () => a.of("message:acked").filter((m) => m.clientMsgId === clientMsgId).length === 2 || undefined,
      );
      expect(b.of("item:state_changed")).toHaveLength(1);
      b.ws.close();
      await b.waitClosed();
      rejoined = await enter(env, env.b);
      expect(rejoined.of("space:snapshot")[0]?.spaceItems[0]?.state).toEqual(changed.state);
    } finally {
      a.ws.close();
      b.ws.close();
      rejoined?.ws.close();
    }
  });

  test("radio controls synchronize two listeners, reject member seeks and stop at the deadline", async () => {
    const env = await mkEnv();
    const [radio] = await deps.db
      .insert(schema.spaceItems)
      .values({
        spaceId: env.spaceId,
        zoneId: env.meeting,
        itemKey: "radio",
        tx: 14,
        ty: 3,
        builtin: true,
        templateObjectKey: "pantry-radio",
      })
      .returning({ id: schema.spaceItems.id });
    if (!radio) throw new Error("No radio");
    const trackId = Bun.randomUUIDv7();
    await deps.db.insert(schema.radioTracks).values({
      spaceId: env.spaceId,
      id: trackId,
      uploadedBy: env.owner,
      title: "Second",
      objectKey: `radio/${trackId}.mp3`,
      mimeType: "audio/mpeg",
      sizeBytes: 420,
      durationMs: 10_000,
      position: 1,
    });
    const owner = await enter(env, env.owner);
    const listener = await enter(env, env.a);
    try {
      for (const [client, userId] of [
        [owner, env.owner],
        [listener, env.a],
      ] as const) {
        await drive(client, 0, 1, () => (client.pos(client.shortId)?.y ?? 0) >= 100);
        await drive(client, 1, 0, () => client.of("zone:entered").some((m) => m.userId === userId));
      }
      const initial = owner.of("space:snapshot")[0]?.spaceItems[0]?.state;
      if (initial?.function !== "radio") throw new Error("No radio state");
      let state = initial;
      const update = async (radioControl: import("@xom/protocol").RadioControl, sender = owner) => {
        clock.advance(1001);
        const clientMsgId = cid();
        const count = listener.of("item:state_changed").length;
        sender.send({
          type: "item:set_state",
          clientMsgId,
          spaceItemId: radio.id,
          state,
          radioControl,
        });
        await sender.waitFor("message:acked", (m) => m.clientMsgId === clientMsgId);
        const received = await listener.until(() => listener.of("item:state_changed")[count]);
        expect(await owner.until(() => owner.of("item:state_changed")[count])).toEqual(received);
        if (received.state.function !== "radio") throw new Error("Unexpected item");
        state = received.state;
        return received;
      };
      const selected = await update({ action: "select", trackId }, listener);
      expect(selected.state).toMatchObject({ playing: true, startedAt: selected.t - 137_484 });
      const bundled = await update({ action: "select", trackId: "chill-lofi" });
      expect(bundled.state).toMatchObject({ playing: true, startedAt: bundled.t });
      const next = await update({ action: "next" });
      expect(state.startedAt).toBe(next.t - 137_484);
      const seek = { action: "seek" as const, trackId, offsetMs: 8000 };
      const denied = cid();
      listener.send({
        type: "item:set_state",
        clientMsgId: denied,
        spaceItemId: radio.id,
        state,
        radioControl: seek,
      });
      expect((await listener.waitFor("message:rejected", (m) => m.clientMsgId === denied)).code).toBe(
        "forbidden",
      );
      const one = await update({ action: "repeat", mode: "one" });
      expect(one.state).toMatchObject({ repeatIndex: 1, repeatMode: "one" });
      const sought = await update(seek);
      expect(state.startedAt).toBe(sought.t - 137_484 - 8000);
      const off = await update({ action: "repeat", mode: "off" });
      expect(off.state).toMatchObject({ endsAt: sought.t + 2000 });
      clock.advance(1000);
      await tick();
      const stopped = await listener.waitFor(
        "item:state_changed",
        (m) => m.state.function === "radio" && !m.state.playing,
      );
      expect(stopped.state).toMatchObject({ startedAt: null, repeatMode: "off" });
    } finally {
      owner.ws.close();
      listener.ws.close();
    }
  });

  test("emote:send broadcasts both thumbs, rate limits at 999 ms and accepts at 1000 ms", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const B = await enter(env, env.b);
    A.send({ type: "emote:send", emoteKey: "thumbs_up" });
    await B.waitFor("emote:shown", (m) => m.emoteKey === "thumbs_up");
    clock.advance(999);
    A.send({ type: "emote:send", emoteKey: "thumbs_down" });
    expect(await A.waitFor("message:rejected", (m) => m.refType === "emote:send")).toMatchObject({
      code: "rate_limited",
      retryAfterMs: 1,
    });
    clock.advance(1);
    A.send({ type: "emote:send", emoteKey: "thumbs_down" });
    await B.waitFor("emote:shown", (m) => m.emoteKey === "thumbs_down");
    expect(B.of("emote:shown").map((m) => m.emoteKey)).toEqual(["thumbs_up", "thumbs_down"]);
  });

  test("snapshots, movement deltas and space chat", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const B = await enter(env, env.b);
    expect(A.of("space:snapshot")[0]?.avatars).toHaveLength(1);
    expect(B.of("space:snapshot")[0]?.avatars).toHaveLength(2);
    expect(B.of("space:snapshot")[0]?.zones.find((z) => z.zoneId === env.meeting)?.name).toBe("Phòng họp A");
    await A.waitFor("avatar:joined", (m) => m.avatar.userId === env.b);

    const start = B.pos(A.shortId);
    expect(start).toBeDefined();
    A.move(1, 0);
    await tick(3);
    const delta = await B.waitFor("avatars:delta", (d) => d.avatars.some((r) => r[0] === A.shortId));
    expect(delta.avatars.find((r) => r[0] === A.shortId)?.[1]).toBeGreaterThan(start?.x ?? 0);
    expect(B.pos(A.shortId)?.x).toBeGreaterThan(start?.x ?? 0);

    const id = cid();
    A.send({ type: "chat:send", clientMsgId: id, channel: "space", text: "xin chào xóm" });
    const [ca, cb] = await Promise.all([
      A.waitFor("chat:message", (m) => m.chatMessage.text === "xin chào xóm"),
      B.waitFor("chat:message", (m) => m.chatMessage.text === "xin chào xóm"),
    ]);
    expect(ca.chatMessage.chatMessageId).toBe(cb.chatMessage.chatMessageId);
    const ack = await A.waitFor("message:acked", (m) => m.clientMsgId === id);
    expect(ack.refId).toBe(ca.chatMessage.chatMessageId);
    A.ws.close();
    B.ws.close();
  });

  test("zone lock, knock and answer end to end", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const B = await enter(env, env.b);

    // A walks into the meeting room
    await drive(A, 0, 1, () => (A.pos(A.shortId)?.y ?? 0) >= 100);
    await drive(A, 1, 0, () =>
      A.of("zone:entered").some((m) => m.userId === env.a && m.zoneId === env.meeting),
    );
    const lockId = cid();
    A.send({ type: "zone:lock", clientMsgId: lockId });
    await A.waitFor("message:acked", (m) => m.clientMsgId === lockId);
    await B.waitFor("zone:locked", (m) => m.zoneId === env.meeting);

    // B walks to the locked door and is blocked
    await drive(B, 0, 1, () => (B.pos(B.shortId)?.y ?? 0) >= 100);
    await drive(B, 1, 0, () => B.of("zone:blocked").length > 0);
    const blocked = B.of("zone:blocked")[0];
    expect(blocked).toMatchObject({ zoneId: env.meeting, reason: "locked", canKnock: true });

    const knockId = cid();
    B.send({ type: "zone:knock", clientMsgId: knockId, zoneId: env.meeting });
    await B.waitFor("message:acked", (m) => m.clientMsgId === knockId);
    await A.waitFor("zone:knocked", (m) => m.userId === env.b);

    const answerId = cid();
    A.send({ type: "zone:answer", clientMsgId: answerId, userId: env.b, accept: true });
    await A.waitFor("message:acked", (m) => m.clientMsgId === answerId);
    const answered = await B.waitFor("zone:knock_answered", (m) => m.outcome === "accepted");
    expect(answered.byUserId).toBe(env.a);

    await drive(B, 1, 0, () => B.of("zone:entered").some((m) => m.userId === env.b && m.via === "knock"));

    // facts reach the DB without the tick ever awaiting it
    await world.flush();
    const open = await deps.db
      .select()
      .from(zoneVisits)
      .where(and(eq(zoneVisits.spaceId, env.spaceId), isNull(zoneVisits.leftAt)));
    expect(open.map((v) => v.userId).sort()).toEqual([env.a, env.b].sort());
    expect(open.every((v) => v.zoneId === env.meeting)).toBe(true);

    // leaving closes the visit
    A.send({ type: "space:leave" });
    await A.waitClosed();
    await world.flush();
    const [va] = await deps.db
      .select()
      .from(zoneVisits)
      .where(and(eq(zoneVisits.userId, env.a), eq(zoneVisits.spaceId, env.spaceId)));
    expect(va?.leftAt).not.toBeNull();
    B.ws.close();
  });

  test("avatar:unstuck exits a zone normally, publishes a position and rate limits the user", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const B = await enter(env, env.b);
    await drive(A, 0, 1, () => (A.pos(A.shortId)?.y ?? 0) >= 100);
    await drive(A, 1, 0, () =>
      A.of("zone:entered").some((m) => m.userId === env.a && m.zoneId === env.meeting),
    );
    await A.waitFor("media:granted", (m) => m.zoneId === env.meeting);
    const before = A.pos(A.shortId);
    expect(before).toBeDefined();

    const clientMsgId = cid();
    A.send({ type: "avatar:unstuck", clientMsgId });
    const [acked, left, revoked, observerLeft] = await Promise.all([
      A.waitFor("message:acked", (m) => m.clientMsgId === clientMsgId),
      A.waitFor("zone:left", (m) => m.userId === env.a && m.zoneId === env.meeting),
      A.waitFor("media:revoked", (m) => m.mediaRoom === `zone-${env.meeting}`),
      B.waitFor("zone:left", (m) => m.userId === env.a && m.zoneId === env.meeting),
    ]);
    expect(acked.clientMsgId).toBe(clientMsgId);
    expect(left).toMatchObject({ zoneId: env.meeting, userId: env.a });
    expect(revoked).toMatchObject({ mediaRoom: `zone-${env.meeting}`, reason: "left_zone" });
    expect(observerLeft).toMatchObject({ zoneId: env.meeting, userId: env.a });

    const positionUpdate = B.waitFor("avatars:delta", (message) =>
      message.avatars.some((row) => row[0] === A.shortId && (row[1] !== before?.x || row[2] !== before?.y)),
    );
    await tick();
    await positionUpdate;
    expect(A.pos(A.shortId)).not.toEqual(before);

    await world.flush();
    const [visit] = await deps.db
      .select()
      .from(zoneVisits)
      .where(and(eq(zoneVisits.userId, env.a), eq(zoneVisits.spaceId, env.spaceId)));
    expect(visit?.leftAt).not.toBeNull();

    const retryId = cid();
    A.send({ type: "avatar:unstuck", clientMsgId: retryId });
    expect(await A.waitFor("message:rejected", (m) => m.clientMsgId === retryId)).toMatchObject({
      refType: "avatar:unstuck",
      code: "rate_limited",
      retryAfterMs: expect.any(Number),
    });
    A.ws.close();
    B.ws.close();
  });
});

describe("reward BusEvents", () => {
  test("replaying a committed enter, exit and same-zone re-entry leaves the newer visit open", async () => {
    const { spaceId, meeting: zoneId, a: userId } = await mkEnv();
    const first = Bun.randomUUIDv7();
    const second = Bun.randomUUIDv7();
    const t = clock.now().getTime();
    const facts: QueuedFact[] = [
      { spaceId, fact: { kind: "zone_entered", zoneVisitId: first, zoneId, userId, via: "walk", t } },
      { spaceId, fact: { kind: "zone_left", zoneVisitId: first, zoneId, userId, t: t + 1 } },
      {
        spaceId,
        fact: { kind: "zone_entered", zoneVisitId: second, zoneId, userId, via: "walk", t: t + 1 },
      },
    ];
    await writeFactBatch(deps, facts);
    await writeFactBatch(deps, facts);
    expect(
      await deps.db
        .select({ id: zoneVisits.id, leftAt: zoneVisits.leftAt, pending: zoneVisits.leftBusPending })
        .from(zoneVisits)
        .where(eq(zoneVisits.spaceId, spaceId))
        .orderBy(zoneVisits.enteredAt),
    ).toEqual([
      { id: first, leftAt: new Date(t + 1), pending: true },
      { id: second, leftAt: null, pending: false },
    ]);
  });

  test("retries a committed zone exit once when the publish acknowledgement is lost", async () => {
    const env = await mkEnv();
    const client = await enter(env, env.a);
    await drive(client, 0, 1, () => (client.pos(client.shortId)?.y ?? 0) >= 100);
    await drive(client, 1, 0, () => client.of("zone:entered").some((m) => m.zoneId === env.meeting));
    await world.flush();

    const visits = () =>
      deps.db
        .select()
        .from(zoneVisits)
        .where(and(eq(zoneVisits.userId, env.a), eq(zoneVisits.zoneId, env.meeting)));
    const [open] = await visits();
    expect(open?.leftAt).toBeNull();
    expect(open?.leftBusPending).toBe(false);
    type ZoneLeftBusEvent = Extract<BusEvent, { type: "zone.left" }>;
    const attempts: { busEvent: ZoneLeftBusEvent; committedLeftAt: number | undefined }[] = [];
    const received: string[] = [];
    const reader = await eventBus.subscribe(
      { group: "test-zone-left", consumer: "test", types: ["zone.left"] },
      async (busEvent) => {
        if (busEvent.type === "zone.left" && busEvent.data.userId === env.a)
          received.push(busEvent.busEventId);
      },
    );
    onWorldPublish = async (busEvent, publish) => {
      if (busEvent.type !== "zone.left" || busEvent.data.userId !== env.a) return publish();
      const [visit] = await visits();
      attempts.push({ busEvent, committedLeftAt: visit?.leftAt?.getTime() });
      await publish();
      if (attempts.length === 1) throw new Error("zone.left publish acknowledgement lost");
    };

    try {
      await drive(client, -1, 0, () => client.of("zone:left").some((m) => m.zoneId === env.meeting));
      expect(attempts).toHaveLength(0);
      await world.flush();
      expect(attempts).toHaveLength(1);
      const closed = await visits();
      expect(closed).toHaveLength(1);
      expect(closed[0]?.leftAt).toBeInstanceOf(Date);
      expect(closed[0]?.leftBusPending).toBe(true);
      const leftAt = closed[0]?.leftAt?.getTime();
      expect(attempts[0]).toMatchObject({
        committedLeftAt: leftAt,
        busEvent: {
          busEventId: open?.id,
          type: "zone.left",
          v: 1,
          t: leftAt,
          spaceId: env.spaceId,
          data: {
            zoneVisitId: open?.id,
            zoneId: env.meeting,
            userId: env.a,
            enteredAt: open?.enteredAt.getTime(),
            leftAt,
          },
        },
      });
      await world.flush();
      expect(attempts).toHaveLength(2);
      expect(attempts[1]).toEqual(attempts[0]);
      await world.flush();
      expect(attempts).toHaveLength(2);
      expect(await visits()).toEqual(closed.map((visit) => ({ ...visit, leftBusPending: false })));

      const firstAttempt = attempts[0]?.busEvent;
      if (!firstAttempt) throw new Error("zone exit was not published");
      const barrierId = Bun.randomUUIDv7();
      await eventBus.publish({ ...firstAttempt, busEventId: barrierId });
      await client.until(() => (received.includes(barrierId) ? true : undefined));
      expect(received).toEqual([firstAttempt.busEventId, barrierId]);
    } finally {
      onWorldPublish = undefined;
      await reader.stop();
      client.ws.close();
    }
  });

  test("broadcasts only placed purchases to the xóm and loads committed purchases on reconnect", async () => {
    const env = await mkEnv();
    const other = await mkEnv();
    const owner = await enter(env, env.owner);
    const member = await enter(env, env.a);
    const otherMember = await enter(other, other.a);
    const itemKey = "painting";
    const price = 100;
    const itemCount = 3;
    await deps.db
      .insert(schema.items)
      .values({ itemKey, kind: "furniture", price, name: "Tranh" })
      .onConflictDoNothing();
    await adjustWallet(deps, {
      owner: { spaceId: env.spaceId },
      currency: "coin",
      delta: price * itemCount,
      idempotencyKey: `purchase-fund-${env.spaceId}`,
    });

    const purchase = (placement?: { tx: number; ty: number }) =>
      purchaseSpaceItem(deps, {
        spaceId: env.spaceId,
        buyerId: env.owner,
        idempotencyKey: Bun.randomUUIDv7(),
        itemKey,
        placement,
      });
    type ItemPurchased = Extract<BusEvent, { type: "item.purchased" }>;
    const itemPurchased = (result: Awaited<ReturnType<typeof purchase>>): ItemPurchased => ({
      type: "item.purchased",
      busEventId: Bun.randomUUIDv7(),
      v: 1,
      t: clock.now().getTime(),
      spaceId: env.spaceId,
      data: {
        purchaseId: result.ledgerEntryId,
        itemKey,
        kind: "furniture",
        buyerId: env.owner,
        walletOwner: "space",
        price,
        spaceItemId: result.spaceItemId,
        userItemId: null,
      },
    });
    const clients = [owner, member, otherMember];
    try {
      const placed = await purchase({ tx: 4, ty: 5 });
      const stored = await purchase();
      const placedEvent = itemPurchased(placed);
      await eventBus.publish({ ...placedEvent, spaceId: other.spaceId });
      await eventBus.publish(itemPurchased(stored));
      await eventBus.publish(placedEvent);
      for (const client of [owner, member]) {
        expect((await client.waitFor("item:placed")).spaceItem).toMatchObject({
          spaceItemId: placed.spaceItemId,
          function: null,
          tx: 4,
          ty: 5,
          stored: false,
        });
      }

      await eventBus.publish({ ...placedEvent, busEventId: Bun.randomUUIDv7() });
      const missedDelivery = await purchase({ tx: 7, ty: 5 });
      member.ws.close();
      await member.waitClosed();
      const rejoined = await enter(env, env.a);
      clients.push(rejoined);
      expect((await rejoined.waitFor("space:snapshot")).spaceItems.map((item) => item.spaceItemId)).toEqual([
        placed.spaceItemId,
        missedDelivery.spaceItemId,
      ]);
      expect(rejoined.of("item:placed")).toHaveLength(0);

      await eventBus.publish({
        type: "wallet.changed",
        busEventId: Bun.randomUUIDv7(),
        v: 1,
        t: clock.now().getTime(),
        spaceId: env.spaceId,
        data: {
          owner: "space",
          ownerId: env.spaceId,
          currency: "coin",
          balance: 0,
          delta: -price,
          reason: "purchase",
          ledgerEntryId: missedDelivery.ledgerEntryId,
        },
      });
      await owner.waitFor("wallet:changed");
      expect(owner.of("item:placed").map(({ spaceItem }) => spaceItem.spaceItemId)).toEqual([
        placed.spaceItemId,
        missedDelivery.spaceItemId,
      ]);
      expect(otherMember.of("item:placed")).toHaveLength(0);
    } finally {
      for (const client of clients) {
        client.ws.close();
        liveClients.delete(client);
      }
    }
  });

  test("coalesces space quest progress every five seconds for current members only", async () => {
    const env = await mkEnv();
    const other = await mkEnv();
    const owner = await enter(env, env.owner);
    const member = await enter(env, env.a);
    const outsider = await enter(other, other.owner);
    const { connectionToken } = await issueConnectionToken(deps, env.b, env.spaceId);
    const unjoined = await openSocket(wsUrl(connectionToken));
    const questId = Bun.randomUUIDv7();
    const secondQuestId = Bun.randomUUIDv7();
    const t = clock.now().getTime();
    const progress = (coins: number, id = questId): Extract<BusEvent, { type: "quest.progressed" }> => ({
      type: "quest.progressed",
      busEventId: Bun.randomUUIDv7(),
      v: 1,
      t,
      spaceId: env.spaceId,
      data: { scope: "space", questId: id, progress: { coins }, target: { coins: 1500 }, completed: false },
    });
    const first = progress(1200);
    const next = progress(1300);
    const complete = progress(1500);
    complete.data.completed = true;
    const personal = progress(90, Bun.randomUUIDv7());
    personal.data.scope = "user";
    try {
      for (const busEvent of [
        personal,
        { ...progress(80), spaceId: null },
        first,
        next,
        complete,
        next,
        { ...progress(10), t: t - 1 },
        progress(100, secondQuestId),
        { ...progress(200), spaceId: other.spaceId },
      ])
        await eventBus.publish(busEvent);
      await outsider.waitFor("quest:progressed", (m) => m.progress.coins === 200);
      await member.waitFor("quest:progressed", (m) => m.questId === secondQuestId);
      unjoined.send({ type: "connection:ping", clientT: 1 });
      await unjoined.waitFor("connection:pong");
      expect(unjoined.of("quest:progressed")).toBeEmpty();
      clock.advance(4999);
      world.tickOnce();
      owner.send({ type: "connection:ping", clientT: 2 });
      await owner.waitFor("connection:pong");
      expect(owner.of("quest:progressed").map((m) => m.progress.coins)).toEqual([1200, 100]);

      clock.advance(1);
      world.tickOnce();
      for (const client of [owner, member]) {
        expect(await client.waitFor("quest:progressed", (m) => m.completed)).toEqual({
          type: "quest:progressed",
          questId,
          progress: { coins: 1500 },
          target: { coins: 1500 },
          completed: true,
          t,
        });
        expect(client.of("quest:progressed").map((m) => m.progress.coins)).toEqual([1200, 100, 1500]);
      }
      expect(outsider.of("quest:progressed").map((m) => m.progress.coins)).toEqual([200]);
    } finally {
      for (const client of [owner, member, outsider, unjoined]) client.ws.close();
    }
  });

  test("routes wallet changes by owner to joined sockets and deduplicates BusEvents", async () => {
    const env = await mkEnv();
    const other = await mkEnv();
    await deps.db.insert(spaceMembers).values({ spaceId: other.spaceId, userId: env.a, role: "member" });
    const personal = await enter(env, env.a);
    const personalOtherSpace = await enter(other, env.a);
    const member = await enter(env, env.b);
    const otherMember = await enter(other, other.b);
    const { connectionToken } = await issueConnectionToken(deps, env.a, env.spaceId);
    const unjoined = await openSocket(wsUrl(connectionToken));

    type WalletBusEvent = Extract<BusEvent, { type: "wallet.changed" }>;
    const walletChanged = (
      spaceId: string,
      owner: WalletBusEvent["data"]["owner"],
      ownerId: string,
      currency: WalletBusEvent["data"]["currency"] = "coin",
    ): WalletBusEvent => ({
      busEventId: Bun.randomUUIDv7(),
      type: "wallet.changed",
      v: 1,
      t: clock.now().getTime(),
      spaceId,
      data: {
        owner,
        ownerId,
        currency,
        balance: 15,
        delta: 5,
        reason: "gathering",
        ledgerEntryId: Bun.randomUUIDv7(),
      },
    });
    const personalCoins = walletChanged(env.spaceId, "user", env.a);
    const fund = walletChanged(env.spaceId, "space", env.spaceId);
    const personalXp = walletChanged(env.spaceId, "user", env.a, "xp");
    const fundNext = walletChanged(env.spaceId, "space", env.spaceId);
    const otherFund = walletChanged(other.spaceId, "space", other.spaceId);
    const messageFor = (busEvent: WalletBusEvent): Extract<ServerMessage, { type: "wallet:changed" }> => ({
      type: "wallet:changed",
      ...busEvent.data,
      t: busEvent.t,
    });
    const waitForWallet = (client: Client, busEvent: WalletBusEvent) =>
      client.waitFor("wallet:changed", (message) => message.ledgerEntryId === busEvent.data.ledgerEntryId);

    try {
      for (const busEvent of [personalCoins, personalCoins, fund, fund, personalXp, fundNext, otherFund])
        await eventBus.publish(busEvent);
      await Promise.all([
        waitForWallet(personal, fundNext),
        waitForWallet(member, fundNext),
        waitForWallet(personalOtherSpace, otherFund),
        waitForWallet(otherMember, otherFund),
      ]);
      unjoined.send({ type: "connection:ping", clientT: 1 });
      await unjoined.waitFor("connection:pong");

      expect(personal.of("wallet:changed")).toEqual(
        [personalCoins, fund, personalXp, fundNext].map(messageFor),
      );
      expect(personalOtherSpace.of("wallet:changed")).toEqual(
        [personalCoins, personalXp, otherFund].map(messageFor),
      );
      expect(member.of("wallet:changed")).toEqual([fund, fundNext].map(messageFor));
      expect(otherMember.of("wallet:changed")).toEqual([otherFund].map(messageFor));
      expect(unjoined.of("wallet:changed")).toHaveLength(0);
    } finally {
      for (const client of [personal, personalOtherSpace, member, otherMember, unjoined]) client.ws.close();
    }
  });

  test("restores opened areas per space and broadcasts a live unlock only once", async () => {
    const restored = await mkEnv();
    const live = await mkEnv();
    const areaKey = "terrace";
    await deps.db.insert(schema.spaceAreas).values({ spaceId: restored.spaceId, areaKey });
    const other = await enter(restored, restored.owner);
    const owner = await enter(live, live.owner);
    const member = await enter(live, live.a);
    try {
      expect((await other.waitFor("space:snapshot")).areas).toContainEqual({ areaKey, state: "unlocked" });
      expect((await owner.waitFor("space:snapshot")).areas).toContainEqual({ areaKey, state: "locked" });
      await deps.db.insert(schema.spaceAreas).values({ spaceId: live.spaceId, areaKey });
      const unlock = areaUnlocked(live.spaceId, areaKey);
      await eventBus.publish(unlock);
      await Promise.all(
        [owner, member].map(async (client) => {
          const message = await client.waitFor("area:unlocked");
          expect(message).toMatchObject(unlock.data);
        }),
      );
      await eventBus.publish(areaUnlocked(live.spaceId, areaKey));
      const newcomer = await enter(live, live.b);
      try {
        expect((await newcomer.waitFor("space:snapshot")).areas).toContainEqual({
          areaKey,
          state: "unlocked",
        });
      } finally {
        newcomer.ws.close();
      }
      expect(other.of("area:unlocked")).toHaveLength(0);
      for (const client of [owner, member]) expect(client.of("area:unlocked")).toHaveLength(1);
    } finally {
      for (const client of [owner, member, other]) client.ws.close();
    }
  });

  test("World blocks movement into the terrace until the persisted unlock reaches the same socket", async () => {
    const env = await mkEnv();
    const client = await enter(env, env.owner);
    try {
      const terrace = templateMap("club_house").areas.find((area) => area.areaKey === "terrace");
      if (!terrace) throw new Error("Missing terrace");
      const edge = terrace.bounds.tx * TILE_PX;
      const x = () => client.pos(client.shortId)?.x ?? 0;
      await drive(client, 1, 0, () => x() >= 12 * TILE_PX);
      await drive(
        client,
        0,
        1,
        () => (client.pos(client.shortId)?.y ?? 0) >= (terrace.bounds.ty + 1) * TILE_PX,
      );
      await drive(client, 1, 0, () => x() >= edge - TILE_PX);
      for (let i = 0; i < 6; i++) {
        client.move(1, 0);
        await tick();
      }
      expect(x()).toBeLessThan(edge);
      await deps.db.insert(schema.spaceAreas).values({ spaceId: env.spaceId, areaKey: terrace.areaKey });
      await eventBus.publish(areaUnlocked(env.spaceId, terrace.areaKey));
      await client.waitFor("area:unlocked");
      await drive(client, 1, 0, () => x() > edge + TILE_PX / 2, 8);
    } finally {
      client.ws.close();
    }
  });

  test("only persisted area events apply, even with stale, concurrent and repeated deliveries", async () => {
    const owner = await mkUser("owner");
    const space = await createSpace(deps, owner, {
      name: "Area test",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const { spaceId } = space;
    const other = await mkEnv();
    const observer = await enter(other, other.owner);
    const client = await enter(space, owner);
    try {
      await expect(eventBus.publish(areaUnlocked(spaceId, "bad key"))).rejects.toThrow();
      await eventBus.publish(areaUnlocked(spaceId, "terrace"));
      await eventBus.publish(areaUnlocked(spaceId, "garden"));
      await deps.db.insert(schema.spaceAreas).values({ spaceId: other.spaceId, areaKey: "terrace" });
      await eventBus.publish(areaUnlocked(other.spaceId, "terrace", Bun.randomUUIDv7()));
      expect((await observer.waitFor("area:unlocked")).questId).toBeNull();
      expect(client.of("area:unlocked")).toHaveLength(0);

      const garden = areaUnlocked(spaceId, "garden");
      const hall = areaUnlocked(spaceId, "event-hall");
      await deps.db
        .insert(schema.spaceAreas)
        .values([garden, hall].map(({ data }) => ({ spaceId, ...data })));
      await Promise.all([hall, hall, garden].map((busEvent) => eventBus.publish(busEvent)));
      await client.waitFor("area:unlocked", (message) => message.areaKey === "garden");
      expect(client.of("area:unlocked").map(({ areaKey, questId }) => ({ areaKey, questId }))).toEqual([
        hall.data,
        garden.data,
      ]);
      expect(observer.of("area:unlocked")).toHaveLength(1);
    } finally {
      observer.ws.close();
      client.ws.close();
    }
  });

  test("a returning member sees an area opened while World was offline without replaying the unlock", async () => {
    const env = await mkEnv();
    const start = () =>
      startWorld({
        config: { appEnv: "test", databaseUrl: "", port: 0, webOrigin: ORIGIN, instance: "world-areas" },
        db: deps.db,
        clock,
        media: new FakeMediaProvider(),
        presenceStore: new MemoryPresenceStore(clock),
        userTopic: new MemoryUserTopic(),
        bus: new MemoryEventBus(),
        timers: false,
        logger: quiet,
      });
    const first = await start();
    try {
      const client = await enterOn(first, env, env.a);
      expect((await client.waitFor("space:snapshot")).areas).toContainEqual({
        areaKey: "terrace",
        state: "locked",
      });
    } finally {
      await first.shutdown();
    }
    await deps.db.insert(schema.spaceAreas).values({ spaceId: env.spaceId, areaKey: "terrace" });
    const restarted = await start();
    try {
      const client = await enterOn(restarted, env, env.a);
      expect((await client.waitFor("space:snapshot")).areas).toContainEqual({
        areaKey: "terrace",
        state: "unlocked",
      });
      expect(client.of("area:unlocked")).toHaveLength(0);
    } finally {
      await restarted.shutdown();
    }
  });

  test("publishes manual and automatic SpaceLevel increases to all joined members within five seconds", async () => {
    const env = await mkEnv();
    const owner = await enter(env, env.owner);
    const member = await enter(env, env.a);
    await adjustWallet(deps, {
      owner: { userId: env.owner },
      currency: "coin",
      delta: 12_000,
      idempotencyKey: `space-level-seed-${env.owner}`,
    });

    const publication = startFundPublication({ ...deps, logger: quiet }, "space.level_changed");
    try {
      expect((await owner.waitFor("space:snapshot")).spaceLevel).toBe(1);
      const manualAt = Date.now();
      await contributeToFund(deps, env.owner, env.spaceId, { amount: 1499, idempotencyKey: "level-two" });
      await contributeToFund(deps, env.owner, env.spaceId, { amount: 1, idempotencyKey: "one-coin" });
      await Promise.all(
        [owner, member].map((c) =>
          c.until(() => c.of("space:level_changed").find((m) => m.spaceLevel === 2), 4_900),
        ),
      );
      expect(Date.now() - manualAt).toBeLessThan(5_000);

      const autoAt = Date.now();
      await grantReward(deps, {
        userId: env.owner,
        spaceId: env.spaceId,
        coins: 17_500,
        xp: 17_500,
        reason: "quest",
        idempotencyKey: `space-level-share-${env.spaceId}`,
      });
      await Promise.all(
        [owner, member].map((c) =>
          c.until(() => c.of("space:level_changed").find((m) => m.spaceLevel === 3), 4_900),
        ),
      );
      expect(Date.now() - autoAt).toBeLessThan(5_000);
    } finally {
      await publication.stop();
    }

    await contributeToFund(deps, env.owner, env.spaceId, { amount: 7000, idempotencyKey: "level-four" });
    const newcomer = await enter(env, env.b);
    try {
      expect((await newcomer.waitFor("space:snapshot")).spaceLevel).toBe(4);
      expect(owner.of("space:level_changed").map((m) => m.spaceLevel)).toEqual([2, 3]);
      await publishSpaceLevelChanges({ ...deps, logger: quiet });
      await owner.waitFor("space:level_changed", (m) => m.spaceLevel === 4);
      expect(owner.of("space:level_changed").map((m) => m.spaceLevel)).toEqual([2, 3, 4]);
      expect(newcomer.of("space:level_changed")).toHaveLength(0);
    } finally {
      for (const c of [owner, member, newcomer]) c.ws.close();
    }
  });

  test("waits for the fund backfill before serving the first snapshot", async () => {
    const dbName = `${DB}_fund_rollout`;
    const admin = new SQL(ADMIN, { max: 1 });
    const url = ADMIN.replace(/\/[^/]*$/, `/${dbName}`);
    const database = createDb(url);
    const stop = new AbortController();
    const migrationDir = new URL("../../../packages/db/drizzle/", import.meta.url);
    const phaseBFund = "0030_phase_b_fund";
    const priorMigrations = await mkdtemp(join(tmpdir(), "xom-world-fund-rollout-"));
    let starting: Promise<WorldServer> | undefined;
    let client: Client | undefined;
    try {
      await admin.unsafe(`CREATE DATABASE ${dbName}`);
      const journal: { entries: { tag: string }[] } = await Bun.file(
        new URL("meta/_journal.json", migrationDir),
      ).json();
      const fundIndex = journal.entries.findIndex(({ tag }) => tag === phaseBFund);
      expect(fundIndex).toBeGreaterThan(0);
      const entries = journal.entries.slice(0, fundIndex);
      await mkdir(join(priorMigrations, "meta"));
      await Promise.all(
        entries.map(({ tag }) =>
          copyFile(new URL(`${tag}.sql`, migrationDir), join(priorMigrations, `${tag}.sql`)),
        ),
      );
      await Bun.write(
        join(priorMigrations, "meta", "_journal.json"),
        JSON.stringify({ ...journal, entries }),
      );
      await migrate(drizzle({ client: database.client }), { migrationsFolder: priorMigrations });

      const ownerId = Bun.randomUUIDv7();
      const fundId = Bun.randomUUIDv7();
      const rolloutDeps = { ...deps, db: database.db };
      await database.client`INSERT INTO users (id, handle, email, display_name)
        VALUES (${ownerId}, 'fund_rollout', 'fund-rollout@ex.vn', 'Fund Rollout')`;
      const { spaceId } = await createSpace(rolloutDeps, ownerId, {
        name: "Fund Rollout",
        templateKey: "club_house",
        visibility: "private",
        description: "",
      });
      await database.client`INSERT INTO wallets (id, owner_kind, space_id, currency, balance, lifetime_earned)
        VALUES (${fundId}, 'space', ${spaceId}, 'coin', 1500, 1500)`;
      await database.client`INSERT INTO ledger_entries (wallet_id, delta, balance_after, reason, idempotency_key)
        VALUES (${fundId}, 1500, 1500, 'adjustment', 'historical-fund-adjustment')`;

      const reservation = Bun.serve({ port: 0, fetch: () => new Response() });
      const port = reservation.port;
      await reservation.stop(true);
      if (!port) throw new Error("Could not reserve a World test port");
      const health = `http://localhost:${port}/health`;
      const waiting = Promise.withResolvers<"waiting">();
      starting = startWorld(
        {
          config: {
            appEnv: "test",
            databaseUrl: url,
            port,
            webOrigin: ORIGIN,
            instance: "world-fund-rollout",
          },
          db: database.db,
          clock,
          media: new FakeMediaProvider(),
          presenceStore: new MemoryPresenceStore(clock),
          userTopic: new MemoryUserTopic(),
          timers: false,
          logger: { ...quiet, info: () => waiting.resolve("waiting") },
        },
        AbortSignal.any([stop.signal, AbortSignal.timeout(6_000)]),
      );
      expect(await Promise.race([starting.then(() => "started"), waiting.promise])).toBe("waiting");
      await expect(fetch(health)).rejects.toThrow();
      await runMigrations(url);

      const ready = await starting;
      expect((await fetch(health)).ok).toBe(true);
      const { connectionToken } = await issueConnectionToken(rolloutDeps, ownerId, spaceId);
      client = await openSocket(`ws://localhost:${ready.port}/ws?token=${connectionToken}`);
      client.send({ type: "space:join", spaceId, protocolVersion: PROTOCOL_VERSION });
      expect((await client.waitFor("space:snapshot")).spaceLevel).toBe(1);
    } finally {
      stop.abort();
      if (client) {
        client.ws.close();
        liveClients.delete(client);
      }
      await (await starting?.catch(() => undefined))?.shutdown();
      await database.close();
      await admin.unsafe(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
      await admin.close();
      await rm(priorMigrations, { recursive: true, force: true });
    }
  }, 10_000);

  test("forwards ledger rewards and keeps the current balance when an older grant publishes last", async () => {
    const env = await mkEnv();
    const client = await enter(env, env.a);
    try {
      const t = clock.now().getTime();
      const makeAward = () => ({
        userId: env.a,
        spaceId: env.spaceId,
        reason: "gathering" as const,
        idempotencyKey: `gathering:${Bun.randomUUIDv7()}:${env.a}`,
        amount: 15,
        sourceBusEventId: Bun.randomUUIDv7(),
        atMs: t,
      });
      const older = makeAward();
      const newer = makeAward();
      for (const award of [older, newer]) {
        await grantReward(deps, { ...award, coins: 15, xp: 15 });
      }
      const rewardDeps = { ...deps, eventBus, capStore: new MemoryRewardCapStore(clock) };
      const sentAt = Date.now();
      await applyCappedReward(rewardDeps, newer);
      const newerMessage = await client.waitFor(
        "wallet:changed",
        (m) => m.owner === "user" && m.currency === "coin",
      );
      await applyCappedReward(rewardDeps, older);
      const olderMessage = await client.waitFor(
        "wallet:changed",
        (m) => m.owner === "user" && m.currency === "coin" && m.ledgerEntryId !== newerMessage.ledgerEntryId,
      );
      expect(Date.now() - sentAt).toBeLessThan(5_000);
      expect([newerMessage, olderMessage].map(({ balance, delta }) => ({ balance, delta }))).toEqual([
        { balance: 24, delta: 12 },
        { balance: 24, delta: 12 },
      ]);
    } finally {
      client.ws.close();
    }
  });
});

describe("upgrade security", () => {
  test("token is single use", async () => {
    const env = await mkEnv();
    const { connectionToken } = await issueConnectionToken(deps, env.a, env.spaceId);
    const first = await openSocket(wsUrl(connectionToken));
    expect(await refusedStatus(connectionToken)).toBe(401);
    first.ws.close();
  });

  test("unknown, missing and oversized tokens get 401", async () => {
    expect(await refusedStatus("nope")).toBe(401);
    expect(await refusedStatus(null)).toBe(401);
    expect(await refusedStatus("x".repeat(500))).toBe(401);
  });

  test("expired token is refused", async () => {
    const env = await mkEnv();
    const { connectionToken } = await issueConnectionToken(deps, env.a, env.spaceId);
    clock.advance(31_000);
    expect(await refusedStatus(connectionToken)).toBe(401);
  });

  test("a user who is no longer a member is refused", async () => {
    const env = await mkEnv();
    const { connectionToken } = await issueConnectionToken(deps, env.a, env.spaceId);
    await deps.db
      .delete(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, env.spaceId), eq(spaceMembers.userId, env.a)));
    expect(await refusedStatus(connectionToken)).toBe(401);
  });

  test("a member removed or banned while connected is disconnected at the next recheck", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const B = await enter(env, env.b);
    await A.waitFor("avatar:joined", (m) => m.avatar.userId === env.b);
    await deps.db
      .delete(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, env.spaceId), eq(spaceMembers.userId, env.b)));
    await world.recheckMembership();
    const closing = await B.waitFor("connection:closing", () => true);
    expect(closing.reason).toBe("removed");
    expect(closing.retryable).toBe(false);
    await A.waitFor("avatar:left", (m) => m.userId === env.b);
    A.ws.close();
  });

  test("wrong, missing or look-alike Origin is refused and does not burn the token", async () => {
    const env = await mkEnv();
    const { connectionToken } = await issueConnectionToken(deps, env.a, env.spaceId);
    expect(await refusedStatus(connectionToken, "http://evil.test")).toBe(403);
    expect(await refusedStatus(connectionToken, `${ORIGIN}.evil.test`)).toBe(403);
    expect(await refusedStatus(connectionToken, `${ORIGIN}/`)).toBe(403);
    expect(await refusedStatus(connectionToken, null)).toBe(403);
    const ok = await openSocket(wsUrl(connectionToken));
    ok.ws.close();
  });

  test("token for another space cannot join this one", async () => {
    const env = await mkEnv();
    const other = await mkEnv();
    const { connectionToken } = await issueConnectionToken(deps, env.a, env.spaceId);
    const c = await openSocket(wsUrl(connectionToken));
    c.send({ type: "space:join", spaceId: other.spaceId, protocolVersion: PROTOCOL_VERSION });
    const r = await c.waitFor("message:rejected");
    expect(r.code).toBe("forbidden");
    await c.waitClosed();
  });
});

describe("frames and abuse", () => {
  test("oversized frame closes the socket (1009)", async () => {
    const env = await mkEnv();
    const c = await enter(env, env.a);
    c.raw(new Uint8Array(20 * 1024));
    const closed = await c.waitClosed();
    // Bun reports the dropped connection as 1009 or 1006 depending on how fast the peer sees the close
    expect([1006, 1009]).toContain(closed.code);
  });

  test("frame over 4 KB but under the hard cap is rejected as payload_too_large", async () => {
    const env = await mkEnv();
    const c = await enter(env, env.a);
    c.raw(new Uint8Array(5 * 1024).fill(0xc0));
    const r = await c.waitFor("message:rejected");
    expect(r.code).toBe("payload_too_large");
    expect(c.closed).toBeNull();
    c.ws.close();
  });

  test("garbage bytes, unknown types and bad fields are rejected without crashing", async () => {
    const env = await mkEnv();
    const c = await enter(env, env.a);
    c.raw(new Uint8Array([0xc1, 0xff, 0x00, 0x13]));
    await c.waitFor("message:rejected", (m) => m.refType === "unknown" && m.code === "validation_failed");
    c.raw(encodeMessage({ type: "totally:unknown" }));
    await c.waitFor("message:rejected", (m) => m.refType === "totally:unknown");
    c.raw(encodeMessage({ type: "avatar:move", tick: 1, dx: 7, dy: 0 }));
    await c.waitFor("message:rejected", (m) => m.refType === "avatar:move");
    c.raw(encodeMessage({ type: "chat:send", clientMsgId: "short" }));
    await c.waitFor("message:rejected", (m) => m.refType === "chat:send");
    // still alive and the world still serves
    c.send({ type: "connection:ping", clientT: 5 });
    const pong = await c.waitFor("connection:pong", (m) => m.clientT === 5);
    expect(pong).toMatchObject({ tick: 0, late: 0 });
    expect(pong.slackMs).toBeUndefined();
    expect((await fetch(`http://localhost:${world.port}/health`)).status).toBe(200);
    c.ws.close();
  });

  test("pong reports the processed tick, late inputs and the slack of applied inputs", async () => {
    const env = await mkEnv();
    const c = await enter(env, env.a);
    c.move(1, 0);
    await tick();
    c.send({ type: "connection:ping", clientT: 11 });
    const first = await c.waitFor("connection:pong", (m) => m.clientT === 11);
    expect(first.tick).toBe(c.serverTick);
    expect(first.late).toBe(0);
    expect(typeof first.slackMs).toBe("number");
    c.send({ type: "avatar:move", tick: c.serverTick, dx: 1, dy: 0 });
    await settle(6);
    clock.advance(1_100);
    c.send({ type: "connection:ping", clientT: 12 });
    const second = await c.waitFor("connection:pong", (m) => m.clientT === 12);
    expect(second.late).toBe(1);
    expect(second.slackMs).toBeUndefined();
    c.ws.close();
  });

  test("text frames close with 1003", async () => {
    const env = await mkEnv();
    const c = await enter(env, env.a);
    c.raw("hello");
    expect((await c.waitClosed()).code).toBe(1003);
  });

  test("messages before space:join get not_joined", async () => {
    const env = await mkEnv();
    const { connectionToken } = await issueConnectionToken(deps, env.a, env.spaceId);
    const c = await openSocket(wsUrl(connectionToken));
    c.send({ type: "avatar:move", tick: 1, dx: 1, dy: 0 });
    expect((await c.waitFor("message:rejected")).code).toBe("not_joined");
    c.ws.close();
  });

  test("wrong protocol version is rejected and closed non-retryable", async () => {
    const env = await mkEnv();
    const { connectionToken } = await issueConnectionToken(deps, env.a, env.spaceId);
    const c = await openSocket(wsUrl(connectionToken));
    c.send({ type: "space:join", spaceId: env.spaceId, protocolVersion: 99 });
    expect((await c.waitFor("message:rejected")).code).toBe("protocol_mismatch");
    expect((await c.waitFor("connection:closing")).retryable).toBe(false);
    await c.waitClosed();
  });

  test("a connection that never joins is closed after 10 s", async () => {
    const env = await mkEnv();
    const { connectionToken } = await issueConnectionToken(deps, env.a, env.spaceId);
    const c = await openSocket(wsUrl(connectionToken));
    clock.advance(JOIN_TIMEOUT_MS + 2_000);
    world.tickOnce();
    expect((await c.waitFor("connection:closing")).reason).toBe("idle_timeout");
    await c.waitClosed();
  });

  test("a silent joined connection is closed after 45 s", async () => {
    const env = await mkEnv();
    const c = await enter(env, env.a);
    clock.advance(46_000);
    world.tickOnce();
    expect((await c.waitFor("connection:closing")).reason).toBe("idle_timeout");
    await c.waitClosed();
  });

  test("rate limit rejects first, heavy abuse closes with rate_limited", async () => {
    const env = await mkEnv();
    const c = await enter(env, env.a);
    c.send({ type: "connection:ping", clientT: 1 });
    c.send({ type: "connection:ping", clientT: 2 });
    const r = await c.waitFor("message:rejected", (m) => m.code === "rate_limited");
    expect(r.refType).toBe("connection:ping");
    expect(r.retryAfterMs).toBeGreaterThan(0);
    for (let i = 0; i < 80; i++) c.send({ type: "connection:ping", clientT: 3 + i });
    const closing = await c.waitFor("connection:closing");
    expect(closing).toMatchObject({ reason: "rate_limited", retryable: true });
    await c.waitClosed();
  });
});

describe("clientMsgId dedup and persistence", () => {
  test("a space message returns, stores and publishes only valid mention IDs", async () => {
    const env = await mkEnv();
    const outsider = await mkUser("outsider");
    const A = await enter(env, env.a);
    const B = await enter(env, env.b);
    const events: BusEvent[] = [];
    const subscription = await eventBus.subscribe(
      { group: `chat-mentions-${cid()}`, consumer: "chat-mentions", types: ["chat.sent"] },
      async (event) => {
        events.push(event);
      },
    );
    try {
      const clientMsgId = cid();
      A.send({
        type: "chat:send",
        clientMsgId,
        channel: "space",
        text: "Hello @member",
        mentions: [env.b, outsider, env.a, env.b],
      });
      const sent = await A.waitFor("chat:message", (m) => m.chatMessage.text === "Hello @member");
      expect(sent.chatMessage.mentions).toEqual([env.b]);
      expect(sent.chatMessage.mentionAll).toBe(false);
      expect(
        (
          await B.waitFor(
            "chat:message",
            (m) => m.chatMessage.chatMessageId === sent.chatMessage.chatMessageId,
          )
        ).chatMessage.mentions,
      ).toEqual([env.b]);
      await world.flush();
      const [row] = await deps.db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.id, sent.chatMessage.chatMessageId));
      expect(row?.mentions).toEqual([env.b]);
      expect(row?.mentionAll).toBe(false);
      const event = await A.until(() =>
        events.find((e) => e.type === "chat.sent" && e.data.chatMessageId === sent.chatMessage.chatMessageId),
      );
      expect(event).toMatchObject({
        type: "chat.sent",
        spaceId: env.spaceId,
        data: {
          mentions: [env.b],
          mentionAll: false,
          senderId: env.a,
          chatMessageId: sent.chatMessage.chatMessageId,
        },
      });
      expect(JSON.stringify(event)).not.toContain("Hello @member");
    } finally {
      await subscription.stop();
      A.ws.close();
      B.ws.close();
    }
  });

  test("owner mentionAll round trips through space and zone messages and chat.sent", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.owner);
    const B = await enter(env, env.b);
    const events: BusEvent[] = [];
    const subscription = await eventBus.subscribe(
      { group: `chat-mention-all-${cid()}`, consumer: "chat-mention-all", types: ["chat.sent"] },
      async (event) => {
        events.push(event);
      },
    );
    try {
      const spaceClientMsgId = cid();
      A.send({
        type: "chat:send",
        clientMsgId: spaceClientMsgId,
        channel: "space",
        text: "Space @all",
        mentionAll: true,
      });
      const spaceMessage = await A.waitFor("chat:message", (m) => m.chatMessage.text === "Space @all");
      expect(spaceMessage.chatMessage.mentionAll).toBe(true);
      expect(
        (
          await B.waitFor(
            "chat:message",
            (m) => m.chatMessage.chatMessageId === spaceMessage.chatMessage.chatMessageId,
          )
        ).chatMessage.mentionAll,
      ).toBe(true);
      await world.flush();
      const [spaceRow] = await deps.db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.id, spaceMessage.chatMessage.chatMessageId));
      expect(spaceRow?.mentionAll).toBe(true);
      const spaceEvent = await A.until(() =>
        events.find((event) => event.type === "chat.sent" && event.data.chatMessageId === spaceRow?.id),
      );
      expect(spaceEvent).toMatchObject({ data: { mentionAll: true } });

      await drive(A, 0, 1, () => (A.pos(A.shortId)?.y ?? 0) >= 100);
      await drive(A, 1, 0, () => A.of("zone:entered").some((message) => message.userId === env.owner));
      await drive(B, 0, 1, () => (B.pos(B.shortId)?.y ?? 0) >= 100);
      await drive(B, 1, 0, () => B.of("zone:entered").some((message) => message.userId === env.b));

      const zoneClientMsgId = cid();
      A.send({
        type: "chat:send",
        clientMsgId: zoneClientMsgId,
        channel: "zone",
        text: "Zone @all",
        mentionAll: true,
      });
      const zoneMessage = await A.waitFor("chat:message", (m) => m.chatMessage.text === "Zone @all");
      expect(zoneMessage.chatMessage.mentionAll).toBe(true);
      expect(
        (
          await B.waitFor(
            "chat:message",
            (m) => m.chatMessage.chatMessageId === zoneMessage.chatMessage.chatMessageId,
          )
        ).chatMessage.mentionAll,
      ).toBe(true);
      await world.flush();
      const [zoneRow] = await deps.db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.id, zoneMessage.chatMessage.chatMessageId));
      expect(zoneRow?.mentionAll).toBe(true);
      const zoneEvent = await A.until(() =>
        events.find((event) => event.type === "chat.sent" && event.data.chatMessageId === zoneRow?.id),
      );
      expect(zoneEvent).toMatchObject({ data: { mentionAll: true } });
    } finally {
      await subscription.stop();
      A.ws.close();
      B.ws.close();
    }
  });

  test("members and guests are forbidden from sending mentionAll", async () => {
    const env = await mkEnv();
    const guest = await mkUser("guest");
    await deps.db.insert(spaceMembers).values({ spaceId: env.spaceId, userId: guest, role: "guest" });
    const memberConnection = await enter(env, env.a);
    const guestConnection = await enter(env, guest);
    try {
      for (const [connection, text] of [
        [memberConnection, "Member @all"],
        [guestConnection, "Guest @all"],
      ] as const) {
        const clientMsgId = cid();
        connection.send({
          type: "chat:send",
          clientMsgId,
          channel: "space",
          text,
          mentionAll: true,
        });
        expect(
          (await connection.waitFor("message:rejected", (message) => message.clientMsgId === clientMsgId))
            .code,
        ).toBe("forbidden");
      }
    } finally {
      memberConnection.ws.close();
      guestConnection.ws.close();
    }
  });

  test("zone mentions use stored private access even while zone entry rollout stays open", async () => {
    const env = await mkEnv();
    await deps.db.update(zones).set({ privacy: "private" }).where(eq(zones.id, env.meeting));
    const A = await enter(env, env.a);
    try {
      await drive(A, 0, 1, () => (A.pos(A.shortId)?.y ?? 0) >= 100);
      await drive(A, 1, 0, () => A.of("zone:entered").some((m) => m.userId === env.a));
      const clientMsgId = cid();
      A.send({
        type: "chat:send",
        clientMsgId,
        channel: "zone",
        text: "Hello @owner @member",
        mentions: [env.owner, env.b],
      });
      const sent = await A.waitFor("chat:message", (m) => m.chatMessage.text === "Hello @owner @member");
      expect(sent.chatMessage.mentions).toEqual([env.owner]);
    } finally {
      A.ws.close();
    }
  });

  test("same clientMsgId is handled once and the ack is replayed", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const B = await enter(env, env.b);
    const id = cid();
    const msg = { type: "chat:send", clientMsgId: id, channel: "space", text: "chỉ một lần" } as const;
    A.send(msg);
    await A.waitFor("message:acked", (m) => m.clientMsgId === id);
    A.send(msg);
    await A.until(() =>
      A.of("message:acked").filter((m) => m.clientMsgId === id).length >= 2 ? true : undefined,
    );
    const acks = A.of("message:acked").filter((m) => m.clientMsgId === id);
    expect(acks[1]?.refId).toBe(acks[0]?.refId);
    await settle(30);
    expect(B.of("chat:message").filter((m) => m.chatMessage.text === "chỉ một lần")).toHaveLength(1);

    await world.flush();
    const rows = await deps.db.select().from(chatMessages).where(eq(chatMessages.spaceId, env.spaceId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: acks[0]?.refId,
      channel: "space",
      authorId: env.a,
      body: "chỉ một lần",
    });
    A.ws.close();
    B.ws.close();
  });

  test("zone chat is delivered to people in the zone only and persisted with its zone", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const B = await enter(env, env.b);
    await drive(A, 0, 1, () => (A.pos(A.shortId)?.y ?? 0) >= 100);
    await drive(A, 1, 0, () => A.of("zone:entered").some((m) => m.userId === env.a));
    const id = cid();
    A.send({ type: "chat:send", clientMsgId: id, channel: "zone", text: "chỉ trong phòng" });
    await A.waitFor("chat:message", (m) => m.chatMessage.text === "chỉ trong phòng");
    await settle(30);
    expect(B.of("chat:message").some((m) => m.chatMessage.text === "chỉ trong phòng")).toBe(false);
    await world.flush();
    const [row] = await deps.db.select().from(chatMessages).where(eq(chatMessages.zoneId, env.meeting));
    expect(row).toMatchObject({ channel: "zone", spaceId: env.spaceId, body: "chỉ trong phòng" });
    A.ws.close();
    B.ws.close();
  });

  test("stale open zone_visits are closed at startup", async () => {
    const env = await mkEnv();
    await deps.db.insert(zoneVisits).values({
      id: Bun.randomUUIDv7(),
      spaceId: env.spaceId,
      zoneId: env.meeting,
      userId: env.a,
      enteredAt: new Date("2026-10-18T02:00:00Z"),
    });
    expect(await closeStaleZoneVisits(deps)).toBeGreaterThanOrEqual(1);
    const [v] = await deps.db.select().from(zoneVisits).where(eq(zoneVisits.userId, env.a));
    expect(v?.leftAt).not.toBeNull();
  });

  test("restart closes an open visit at last_seen_at, not at restart time", async () => {
    const env = await mkEnv();
    const T = new Date("2026-10-18T02:00:00Z");
    await deps.db.insert(zoneVisits).values({
      id: Bun.randomUUIDv7(),
      spaceId: env.spaceId,
      zoneId: env.meeting,
      userId: env.a,
      enteredAt: T,
      lastSeenAt: T,
    });
    const at = new Date(T.getTime() + 60_000);
    await touchOpenZoneVisits(deps, { spaceIds: [env.spaceId], at });
    await closeStaleZoneVisits(deps);
    const [v] = await deps.db.select().from(zoneVisits).where(eq(zoneVisits.userId, env.a));
    expect(v?.leftAt?.toISOString()).toBe("2026-10-18T02:01:00.000Z");
    expect(v?.leftBusPending).toBe(true);
  });

  test("a never-touched visit closes at entered_at", async () => {
    const env = await mkEnv();
    const T = new Date("2026-10-18T02:00:00Z");
    await deps.db.insert(zoneVisits).values({
      id: Bun.randomUUIDv7(),
      spaceId: env.spaceId,
      zoneId: env.meeting,
      userId: env.a,
      enteredAt: T,
      lastSeenAt: T,
    });
    await closeStaleZoneVisits(deps);
    const [v] = await deps.db.select().from(zoneVisits).where(eq(zoneVisits.userId, env.a));
    expect(v?.leftAt?.toISOString()).toBe(T.toISOString());
  });

  test("touchZoneVisits advances last_seen_at of open visits only", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a); // keeps the space runtime alive
    const openId = Bun.randomUUIDv7();
    const old = new Date("2026-10-18T01:00:00Z");
    await deps.db.insert(zoneVisits).values({
      id: openId,
      spaceId: env.spaceId,
      zoneId: env.meeting,
      userId: env.a,
      enteredAt: old,
      lastSeenAt: old,
    });
    const closedId = Bun.randomUUIDv7();
    await deps.db.insert(zoneVisits).values({
      id: closedId,
      spaceId: env.spaceId,
      zoneId: env.library,
      userId: env.b,
      enteredAt: old,
      lastSeenAt: old,
      leftAt: old,
    });
    clock.advance(30_000);
    await world.touchZoneVisits();
    const [after] = await deps.db.select().from(zoneVisits).where(eq(zoneVisits.id, openId));
    expect(after?.lastSeenAt.getTime()).toBe(clock.now().getTime());
    const [closed] = await deps.db.select().from(zoneVisits).where(eq(zoneVisits.id, closedId));
    expect(closed?.lastSeenAt.getTime()).toBe(old.getTime());
    A.ws.close();
  });

  test("touchZoneVisits skips a ready space with no connected users", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const id = Bun.randomUUIDv7();
    const enteredAt = new Date("2026-10-18T01:00:00Z");
    await deps.db.insert(zoneVisits).values({
      id,
      spaceId: env.spaceId,
      zoneId: env.meeting,
      userId: env.a,
      enteredAt,
      lastSeenAt: enteredAt,
    });
    A.ws.close();
    await A.waitClosed();

    clock.advance(30_000);
    await world.touchZoneVisits();
    const [visit] = await deps.db.select().from(zoneVisits).where(eq(zoneVisits.id, id));
    expect(visit?.lastSeenAt.getTime()).toBe(enteredAt.getTime());
  });
});

describe("direct messages", () => {
  test("dm reaches both users in every tab and space across world processes", async () => {
    const env = await mkEnv();
    const other = await mkEnv();
    await deps.db.insert(spaceMembers).values([
      { spaceId: other.spaceId, userId: env.a, role: "member" },
      { spaceId: other.spaceId, userId: env.b, role: "member" },
    ]);
    const second = await startWorld({
      config: {
        appEnv: "test",
        databaseUrl: "",
        port: 0,
        webOrigin: ORIGIN,
        instance: "world-dm-second",
      },
      db: deps.db,
      clock,
      media: new FakeMediaProvider(),
      presenceStore: new MemoryPresenceStore(clock),
      bus: eventBus,
      userTopic: worldTopic,
      timers: false,
      logger: quiet,
    });
    const clients: Client[] = [];
    try {
      clients.push(await enter(env, env.a));
      clients.push(await enterOn(second, other, env.a));
      clients.push(await enter(env, env.b));
      clients.push(await enterOn(second, other, env.b));
      const id = cid();
      clients[0]?.send({
        type: "chat:send",
        clientMsgId: id,
        channel: "dm",
        toUserId: env.b,
        text: "across processes",
      });
      expect(typeof (await clients[0]?.waitFor("message:acked", (m) => m.clientMsgId === id))?.refId).toBe(
        "string",
      );
      for (const client of clients)
        await client.waitFor("chat:message", (m) => m.chatMessage.text === "across processes");
      await settle(20);
      for (const client of clients)
        expect(
          client.of("chat:message").filter((m) => m.chatMessage.text === "across processes"),
        ).toHaveLength(1);
    } finally {
      for (const client of clients) client.ws.close();
      await second.shutdown();
    }
  });

  test("user topic unsubscribes after the last local connection closes", async () => {
    const env = await mkEnv();
    const other = await mkEnv();
    await deps.db.insert(spaceMembers).values({ spaceId: other.spaceId, userId: env.b, role: "member" });
    const first = await enter(env, env.b);
    const second = await enter(other, env.b);
    expect(worldTopic.subscriberCount(env.b)).toBe(1);
    first.ws.close();
    await first.waitClosed();
    expect(worldTopic.subscriberCount(env.b)).toBe(1);
    second.ws.close();
    await second.waitClosed();
    await second.until(() => (worldTopic.subscriberCount(env.b) === 0 ? true : undefined));
    expect(worldTopic.subscriberCount(env.b)).toBe(0);
  });

  test("default shared_spaces lets members DM, reaches every tab; nobody blocks", async () => {
    const env = await mkEnv();
    const other = await mkEnv();
    // B is also in another space, connected there too
    await deps.db.insert(spaceMembers).values({ spaceId: other.spaceId, userId: env.b, role: "member" });
    const A = await enter(env, env.a);
    const B1 = await enter(env, env.b);
    const B2 = await enter(other, env.b);

    const id = cid();
    A.send({ type: "chat:send", clientMsgId: id, channel: "dm", toUserId: env.b, text: "riêng" });
    await A.waitFor("message:acked", (m) => m.clientMsgId === id);
    for (const c of [A, B1, B2]) await c.waitFor("chat:message", (m) => m.chatMessage.text === "riêng");

    await world.flush();
    const [row] = await deps.db
      .select()
      .from(chatMessages)
      .where(and(eq(chatMessages.channel, "dm"), eq(chatMessages.body, "riêng")));
    expect(row).toMatchObject({ spaceId: null, zoneId: null, authorId: env.a, body: "riêng" });
    expect(row?.mentions).toEqual([]);
    expect((row?.dmUserLow ?? "") < (row?.dmUserHigh ?? "")).toBe(true);

    const invalidId = cid();
    A.send({
      type: "chat:send",
      clientMsgId: invalidId,
      channel: "dm",
      toUserId: env.b,
      text: "Hello @member",
      mentions: [env.b],
    });
    expect((await A.waitFor("message:rejected", (m) => m.clientMsgId === invalidId)).code).toBe(
      "validation_failed",
    );

    const invalidMentionAllId = cid();
    A.send({
      type: "chat:send",
      clientMsgId: invalidMentionAllId,
      channel: "dm",
      toUserId: env.b,
      text: "DM @all",
      mentionAll: true,
    });
    expect((await A.waitFor("message:rejected", (m) => m.clientMsgId === invalidMentionAllId)).code).toBe(
      "validation_failed",
    );

    await deps.db
      .insert(userSettings)
      .values({ userId: env.b, settings: { privacy: { dmFrom: "nobody" } } })
      .onConflictDoNothing();
    const id2 = cid();
    const publishedBeforeBlock = worldTopic.publishCount;
    clock.advance(1_000);
    A.send({ type: "chat:send", clientMsgId: id2, channel: "dm", toUserId: env.b, text: "bị chặn" });
    const rej = await A.waitFor("message:rejected", (m) => m.clientMsgId === id2);
    expect(rej.code).toBe("forbidden");
    expect(worldTopic.publishCount).toBe(publishedBeforeBlock);
    await settle(30);
    expect(B1.of("chat:message").some((m) => m.chatMessage.text === "bị chặn")).toBe(false);
    for (const c of [A, B1, B2]) c.ws.close();
  });
});

describe("second tab and reconnect", () => {
  test("second tab in the same space replaces the first; another space keeps both", async () => {
    const env = await mkEnv();
    const other = await mkEnv();
    await deps.db.insert(spaceMembers).values({ spaceId: other.spaceId, userId: env.a, role: "member" });
    const first = await enter(env, env.a);
    const elsewhere = await enter(other, env.a);
    const second = await enter(env, env.a);
    const closing = await first.waitFor("connection:closing");
    expect(closing).toMatchObject({ reason: "replaced", retryable: false });
    await first.waitClosed();
    expect(second.of("space:snapshot")[0]?.self.resumed).toBe(true);
    expect(second.shortId).toBe(first.shortId);
    expect(elsewhere.closed).toBeNull();
    // the replaced tab closing must not put the live avatar into grace
    await settle(30);
    world.tickOnce();
    second.send({ type: "connection:ping", clientT: 1 });
    await second.waitFor("connection:pong");
    expect(second.closed).toBeNull();
    second.ws.close();
    elsewhere.ws.close();
  });

  test("reconnect with a new token inside the grace period resumes the same avatar", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const B = await enter(env, env.b);
    const shortId = A.shortId;
    A.ws.close();
    await A.waitClosed();
    await settle(30);
    await tick(2);
    const away = await B.waitFor("presence:changed", (m) => m.userId === env.a);
    expect(away.presence.state).toBe("away");

    clock.advance(10_000); // well inside the 30 s grace
    const A2 = await enter(env, env.a);
    const snap = A2.of("space:snapshot")[0];
    expect(snap?.self.resumed).toBe(true);
    expect(snap?.self.shortId).toBe(shortId);
    expect(snap?.avatars.filter((a) => a.userId === env.a)).toHaveLength(1);
    A2.ws.close();
    B.ws.close();
  });

  test("after the grace period the avatar is gone and a join starts fresh", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const B = await enter(env, env.b);
    A.ws.close();
    await A.waitClosed();
    await settle(30);
    clock.advance(31_000);
    world.tickOnce();
    await B.waitFor("avatar:left", (m) => m.userId === env.a);
    const A2 = await enter(env, env.a);
    expect(A2.of("space:snapshot")[0]?.self.resumed).toBe(false);
    A2.ws.close();
    B.ws.close();
  });
});

describe("focus confirmations", () => {
  test("ignores a confirmation when the user has no active focus session", async () => {
    const bus = new MemoryEventBus();
    const infoMessages: string[] = [];
    const focusSessionId = Bun.randomUUIDv7();
    const checkId = Bun.randomUUIDv7();
    const target = await startWorld({
      presenceStore: new MemoryPresenceStore(clock),
      config: {
        appEnv: "test",
        databaseUrl: "",
        port: 0,
        webOrigin: ORIGIN,
        instance: "world-focus-confirm-no-session",
      },
      db: deps.db,
      clock,
      media: new FakeMediaProvider(),
      bus,
      userTopic: new MemoryUserTopic(),
      timers: false,
      logger: {
        info: (message) => infoMessages.push(message),
        warn() {},
        error() {},
      },
    });
    try {
      await bus.publish({
        busEventId: Bun.randomUUIDv7(),
        type: "focus.confirmed",
        v: 1,
        t: clock.now().getTime(),
        spaceId: null,
        data: { focusSessionId, checkId, userId: Bun.randomUUIDv7() },
      });
    } finally {
      await target.shutdown();
    }

    expect(infoMessages).toEqual([
      `ignored focus.confirmed: focusSessionId=${focusSessionId} checkId=${checkId}`,
    ]);
    expect(bus.deadLetters()).toEqual([]);
  });
});

describe("notifications", () => {
  test("notification.created reaches tabs on every world process through UserTopic", async () => {
    const env = await mkEnv();
    const second = await startWorld({
      config: {
        appEnv: "test",
        databaseUrl: "",
        port: 0,
        webOrigin: ORIGIN,
        instance: "world-notification-second",
      },
      db: deps.db,
      clock,
      media: new FakeMediaProvider(),
      presenceStore: new MemoryPresenceStore(clock),
      bus: eventBus,
      userTopic: worldTopic,
      timers: false,
      logger: quiet,
    });
    const tabs: Client[] = [];
    try {
      tabs.push(await enter(env, env.b));
      tabs.push(await enterOn(second, env, env.b));
      const chatMessageId = Bun.randomUUIDv7();
      const payload = {
        chatMessageId,
        channel: "space",
        spaceId: env.spaceId,
        zoneId: null,
        senderId: env.a,
        mentionAll: false,
      };
      const [notification] = await deps.db
        .insert(notifications)
        .values({
          userId: env.b,
          kind: "mention",
          spaceId: env.spaceId,
          payload,
          dedupeKey: `mention:${chatMessageId}:${env.b}`,
        })
        .returning({ notificationId: notifications.id });
      if (!notification) throw new Error("notification row was not inserted");
      await eventBus.publish({
        busEventId: Bun.randomUUIDv7(),
        type: "notification.created",
        v: 1,
        t: clock.now().getTime(),
        spaceId: env.spaceId,
        data: {
          notificationId: notification.notificationId,
          userId: env.b,
          kind: "mention",
          data: payload,
        },
      });
      for (const tab of tabs) {
        const message = await tab.waitFor("notification:created");
        expect(message).toMatchObject({
          notification: {
            notificationId: notification.notificationId,
            kind: "mention",
            data: payload,
          },
          unreadCount: 1,
        });
      }
      await settle(20);
      for (const tab of tabs) expect(tab.of("notification:created")).toHaveLength(1);
    } finally {
      for (const tab of tabs) tab.ws.close();
      await second.shutdown();
    }
  });
});

describe("presence", () => {
  test("stores the self-selected state, refreshes it, and deletes it on disconnect", async () => {
    const env = await mkEnv();
    const client = await enter(env, env.a);
    const waitForState = async (state: "online" | "busy") => {
      for (let attempt = 0; attempt < 20; attempt++) {
        const current = await presenceStore.get(env.spaceId, env.a);
        if (current?.state === state) return current;
        await settle(5);
      }
      throw new Error(`presence did not become ${state}`);
    };

    expect(await waitForState("online")).toMatchObject({ state: "online" });
    client.send({ type: "presence:set", state: "busy" });
    const changed = await waitForState("busy");
    await world.refreshPresence();
    expect(await presenceStore.get(env.spaceId, env.a)).toEqual(changed);

    client.ws.close();
    await client.waitClosed();
    await expect(presenceStore.get(env.spaceId, env.a)).resolves.toBeNull();
  });
});

describe("space lifecycle and shutdown", () => {
  test("an empty space runtime is disposed after the grace period", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    const before = world.stats().spaces;
    A.send({ type: "space:leave" });
    await A.waitClosed();
    world.tickOnce(); // starts the empty timer
    clock.advance(61_000);
    world.tickOnce();
    expect(world.stats().spaces).toBeLessThan(before);
  });

  test("shutdown closes sockets with server_restart and flushes pending facts", async () => {
    const env = await mkEnv();
    const c = createDb(ADMIN.replace(/\/[^/]*$/, `/${DB}`));
    const w = await startWorld({
      config: { appEnv: "test", databaseUrl: "", port: 0, webOrigin: ORIGIN, instance: "world-test" },
      db: c.db,
      clock,
      media: new FakeMediaProvider(),
      presenceStore,
      userTopic: new MemoryUserTopic(),
      timers: false,
      logger: quiet,
    });
    const { connectionToken } = await issueConnectionToken(deps, env.a, env.spaceId);
    const sock = await new Promise<Client>((resolve, reject) => {
      const ws = new WebSocket(`ws://localhost:${w.port}/ws?token=${connectionToken}`, {
        headers: { origin: ORIGIN },
      } as never);
      ws.addEventListener("open", () => resolve(new Client(ws)), { once: true });
      ws.addEventListener("error", () => reject(new Error("socket error")), { once: true });
    });
    sock.send({ type: "space:join", spaceId: env.spaceId, protocolVersion: PROTOCOL_VERSION });
    await sock.waitFor("space:snapshot");
    const id = cid();
    sock.send({ type: "chat:send", clientMsgId: id, channel: "space", text: "trước khi tắt" });
    await sock.waitFor("message:acked", (m) => m.clientMsgId === id);
    await w.shutdown();
    expect((await sock.waitFor("connection:closing")).reason).toBe("server_restart");
    const rows = await deps.db.select().from(chatMessages).where(eq(chatMessages.spaceId, env.spaceId));
    expect(rows.map((r) => r.body)).toEqual(["trước khi tắt"]);
    expect(await fetch(`http://localhost:${w.port}/health`).catch(() => null)).toBeNull();
    await c.close();
  });
});

void connectionTokens;

test("focus check-in crosses spaces and survives same-space reconnect", async () => {
  const host = await mkEnv();
  const other = await mkEnv();
  await deps.db.insert(spaceMembers).values({ spaceId: other.spaceId, userId: host.a, role: "member" });
  const a = await enter(host, host.a);
  const b = await enter(other, host.a);
  try {
    a.send({ type: "focus:start", clientMsgId: cid(), rhythm: "free" });
    const started = await a.waitFor("focus:started");
    expect((await b.waitFor("focus:started")).focusSession).toEqual(started.focusSession);

    clock.advance(60 * 60_000);
    for (const tab of [a, b]) {
      tab.send({ type: "connection:ping", clientT: 1 });
      await tab.waitFor("connection:pong", (m) => m.clientT === 1);
    }
    world.tickOnce();
    const prompt = await a.waitFor("focus:check");
    expect((await b.waitFor("focus:check")).checkId).toBe(prompt.checkId);

    const resumed = await enter(host, host.a);
    try {
      expect((await a.waitFor("connection:closing")).reason).toBe("replaced");
      expect((await resumed.waitFor("focus:check")).checkId).toBe(prompt.checkId);
      b.send({ type: "focus:confirm", focusSessionId: prompt.focusSessionId, checkId: prompt.checkId });
      const refreshed = (m: Extract<ServerMessage, { type: "focus:started" }>) =>
        m.focusSession.focusSessionId === prompt.focusSessionId &&
        m.focusSession.nextCheckAt > prompt.deadline;
      expect((await resumed.waitFor("focus:started", refreshed)).focusSession).toEqual(
        (await b.waitFor("focus:started", refreshed)).focusSession,
      );
    } finally {
      resumed.ws.close();
    }
  } finally {
    a.ws.close();
    b.ws.close();
  }
});

test("two members talk to Mây at once, and only the player can talk during a game", async () => {
  const { owner, peer, space, target } = await startResidentWorld();
  const clients: Client[] = [];
  const ask = async (client: Client, request: Extract<ClientMessage, { type: "npc:request" }>["request"]) => {
    const requestId = cid();
    client.send({ type: "npc:request", requestId, request });
    return client.waitFor("npc:replied", (message) => message.requestId === requestId);
  };
  try {
    const a = await enterOn(target, space, owner);
    clients.push(a);
    const b = await enterOn(target, space, peer);
    clients.push(b);
    const [first, second] = await Promise.all([
      ask(a, { action: "chat", text: "hello" }),
      ask(b, { action: "chat", text: "hi" }),
    ]);
    expect([first.error, second.error]).toEqual([undefined, undefined]);
    expect((await ask(a, { action: "invite" })).error).toBeUndefined();
    expect((await ask(b, { action: "chat", text: "still there?" })).error).toBe(
      "Mây đang chơi bóng bàn. Cậu đợi xong ván nhé.",
    );
  } finally {
    for (const client of clients) {
      liveClients.delete(client);
      client.ws.close();
    }
    await target.shutdown();
  }
});

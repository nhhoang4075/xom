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
import { createDb, runMigrations, schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { decodeServerMessage, encodeClientMessage } from "@xom/protocol/codec";
import { type ClientMessage, PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol/realtime";
import { createSpace, DEFAULT_CONFIG, type Deps, issueConnectionToken } from "@xom/services";
import { SQL } from "bun";
import { and, eq } from "drizzle-orm";
import type { WorldConfig } from "#src/config/config.ts";
import { startWorld, type WorldServer } from "#src/server.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_world_test"}_zone_access`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const ORIGIN = "http://web.test";
const { users, spaceMembers, zones, zoneAccess } = schema;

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
      baseDir: ".data/test-world-zone-access-objects",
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

const zoneConfigured = (spaceId: string | null, zoneId: string, accessChanged: boolean): BusEvent => ({
  busEventId: Bun.randomUUIDv7(),
  type: "zone.configured",
  v: 1,
  t: clock.now().getTime(),
  spaceId,
  data: { zoneId, name: "Thư viện", privacy: "private", mode: "quiet", accessChanged },
});

async function libraryZoneId(spaceId: string): Promise<string> {
  const [row] = await deps.db
    .select({ id: zones.id })
    .from(zones)
    .where(and(eq(zones.spaceId, spaceId), eq(zones.zoneKey, "library")));
  if (!row) throw new Error("library zone missing");
  return row.id;
}

const accessMessages = (c: Client) =>
  c.msgs.filter(
    (m): m is Extract<ServerMessage, { type: "zone:access_changed" }> => m.type === "zone:access_changed",
  );

describe("BusEvent zone.configured with accessChanged -> zone:access_changed to the people it concerns", () => {
  const bus = new MemoryEventBus();
  let w: WorldServer;
  beforeAll(async () => {
    w = await startOn(bus, `world-${Bun.randomUUIDv7()}`);
  });

  test("a granted and then revoked user gets their new list; the others get nothing", async () => {
    const [owner, a, b] = [await mkUser("owner"), await mkUser("an"), await mkUser("minh")];
    const spaceId = await mkSpace(owner, [a, b]);
    const library = await libraryZoneId(spaceId);
    const A = await enter(w, spaceId, a);
    const B = await enter(w, spaceId, b);
    const snapshot = A.msgs.find((m) => m.type === "space:snapshot");
    expect(snapshot?.type === "space:snapshot" ? snapshot.zoneAccess : null).toEqual([]);

    await deps.db.insert(zoneAccess).values({ zoneId: library, userId: a, grantedBy: owner });
    await bus.publish(zoneConfigured(spaceId, library, true));
    const granted = await A.until(() => accessMessages(A)[0]);
    expect(granted.zoneIds).toEqual([library]);
    await Bun.sleep(100);
    expect(accessMessages(B)).toHaveLength(0);

    await deps.db.delete(zoneAccess).where(and(eq(zoneAccess.zoneId, library), eq(zoneAccess.userId, a)));
    await bus.publish(zoneConfigured(spaceId, library, true));
    const revoked = await A.until(() => accessMessages(A)[1]);
    expect(revoked.zoneIds).toEqual([]);
    expect(accessMessages(B)).toHaveLength(0);
    A.ws.close();
    B.ws.close();
  });

  test("accessChanged false, another space and a null spaceId send nothing", async () => {
    const [owner, a] = [await mkUser("owner"), await mkUser("an")];
    const spaceId = await mkSpace(owner, [a]);
    const other = await mkSpace(owner, [a]);
    const library = await libraryZoneId(spaceId);
    const A = await enter(w, spaceId, a);
    await deps.db.insert(zoneAccess).values({ zoneId: library, userId: a, grantedBy: owner });
    await bus.publish(zoneConfigured(spaceId, library, false));
    await bus.publish(zoneConfigured(other, library, true));
    await bus.publish(zoneConfigured(null, library, true));
    await Bun.sleep(150);
    expect(accessMessages(A)).toHaveLength(0);
    await bus.publish(zoneConfigured(spaceId, library, true));
    expect((await A.until(() => accessMessages(A)[0])).zoneIds).toEqual([library]);
    A.ws.close();
  });
});

const configuredNames = (c: Client) => c.msgs.flatMap((m) => (m.type === "zone:configured" ? [m.name] : []));

describe("BusEvent zone.configured -> zone:configured with the stored name", () => {
  const bus = new MemoryEventBus();
  let w: WorldServer;
  beforeAll(async () => {
    w = await startOn(bus, `world-${Bun.randomUUIDv7()}`);
  });

  test("a rename reaches connected and later users; a late event keeps the current name", async () => {
    const [owner, a, b] = [await mkUser("owner"), await mkUser("an"), await mkUser("minh")];
    const spaceId = await mkSpace(owner, [a, b]);
    const library = await libraryZoneId(spaceId);
    const A = await enter(w, spaceId, a);
    await deps.db.update(zones).set({ name: "Phòng đọc" }).where(eq(zones.id, library));
    await bus.publish(zoneConfigured(spaceId, library, false));
    await A.until(() => configuredNames(A)[0]);
    await bus.publish(zoneConfigured(spaceId, library, false));
    await A.until(() => configuredNames(A)[1]);
    expect(configuredNames(A)).toEqual(["Phòng đọc", "Phòng đọc"]);

    const B = await enter(w, spaceId, b);
    const snapshot = B.msgs.find((m) => m.type === "space:snapshot");
    const zone =
      snapshot?.type === "space:snapshot" ? snapshot.zones.find((z) => z.zoneId === library) : null;
    expect(zone?.name).toBe("Phòng đọc");
    A.ws.close();
    B.ws.close();
  });
});

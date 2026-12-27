import { afterAll, beforeAll, describe, test } from "bun:test";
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
import { PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol/realtime";
import {
  createSpace,
  DEFAULT_CONFIG,
  type Deps,
  issueConnectionToken,
  updateUserSettings,
} from "@xom/services";
import { SQL } from "bun";
import type { WorldConfig } from "#src/config/config.ts";
import { startWorld, type WorldServer } from "#src/server.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_world_test"}_privacy`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const ORIGIN = "http://web.test";
const { users, spaceMembers } = schema;

let deps: Deps;
let world: WorldServer;
let close: () => Promise<void>;
const clock = new FakeClock(new Date("2026-12-08T03:00:00.000Z"));
const bus = new MemoryEventBus();
const quiet = { info() {}, warn() {}, error() {} };

beforeAll(async () => {
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB}`);
  await admin.close();
  const dbUrl = ADMIN.replace(/\/[^/]*$/, `/${DB}`);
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
      baseDir: ".data/test-world-privacy-objects",
      apiOrigin: "http://localhost:3001",
      secret: "world-test-object-secret-123456",
      clock,
    }),
    rateLimiter: new MemoryRateLimiter(clock),
    presenceStore: new MemoryPresenceStore(clock),
    collab: new FakeCollabGateway(),
    eventBus: bus,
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
      databaseUrl: dbUrl,
      port: 0,
      webOrigin: ORIGIN,
      instance: `world-${Bun.randomUUIDv7()}`,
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
});

afterAll(async () => {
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

async function until<T>(find: () => T | undefined, timeoutMs = 2000): Promise<T> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const v = find();
    if (v !== undefined) return v;
    if (Date.now() > end) throw new Error("timeout");
    await Bun.sleep(2);
  }
}

async function enter(spaceId: string, userId: string) {
  const { connectionToken } = await issueConnectionToken(deps, userId, spaceId);
  const url = `ws://localhost:${world.port}/ws?token=${encodeURIComponent(connectionToken)}`;
  const ws = new WebSocket(url, { headers: { origin: ORIGIN } } as never);
  ws.binaryType = "arraybuffer";
  const msgs: ServerMessage[] = [];
  ws.addEventListener("message", (ev) => {
    const d = decodeServerMessage(new Uint8Array(ev.data as ArrayBuffer));
    if (d.ok) msgs.push(d.message);
  });
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", () => reject(new Error("socket error")), { once: true });
  });
  ws.send(
    encodeClientMessage({
      type: "space:join",
      spaceId,
      protocolVersion: PROTOCOL_VERSION,
    }) as Uint8Array<ArrayBuffer>,
  );
  const snapshot = await until(() => msgs.find((m) => m.type === "space:snapshot"));
  return { ws, msgs, snapshot };
}

const activities = (msgs: ServerMessage[], userId: string) =>
  msgs.flatMap((m) => (m.type === "presence:changed" && m.userId === userId ? [m.presence.activity] : []));

async function ticking<T>(find: () => T | undefined): Promise<T> {
  return until(() => {
    clock.advance(Math.round(TICK_MS));
    world.tickOnce();
    return find();
  });
}

describe("BusEvent privacy.changed -> presence:changed", () => {
  test("turning showFocusing off and on again during a session updates what others see", async () => {
    const [owner, a, b] = [await mkUser("owner"), await mkUser("an"), await mkUser("minh")];
    const spaceId = await mkSpace(owner, [a, b]);
    const focuser = await enter(spaceId, a);
    const peer = await enter(spaceId, b);

    focuser.ws.send(
      encodeClientMessage({
        type: "focus:start",
        clientMsgId: "privacy-0001",
        rhythm: "free",
      }) as Uint8Array<ArrayBuffer>,
    );
    await ticking(() => activities(peer.msgs, a).find((activity) => activity === "focusing"));

    await updateUserSettings(deps, a, { privacy: { showFocusing: false } });
    await ticking(() => (activities(peer.msgs, a).at(-1) === null ? true : undefined));

    await updateUserSettings(deps, a, { privacy: { showFocusing: true } });
    await ticking(() => (activities(peer.msgs, a).at(-1) === "focusing" ? true : undefined));

    focuser.ws.close();
    peer.ws.close();
  });
});

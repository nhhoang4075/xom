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
import type { Look } from "@xom/protocol";
import { decodeServerMessage, encodeClientMessage } from "@xom/protocol/codec";
import { PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol/realtime";
import { createSpace, DEFAULT_CONFIG, type Deps, issueConnectionToken, updateMyLook } from "@xom/services";
import { SQL } from "bun";
import type { WorldConfig } from "#src/config/config.ts";
import { startWorld, type WorldServer } from "#src/server.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_world_test"}_look`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const ORIGIN = "http://web.test";
const { users, spaceMembers } = schema;

const NEW_LOOK: Look = {
  body: { itemKey: "body_03" },
  outfit: { itemKey: "outfit_01", variant: "05" },
  hair: null,
};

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
      baseDir: ".data/test-world-look-objects",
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

const lookChanges = (msgs: ServerMessage[]) => msgs.filter((m) => m.type === "avatar:look_changed");

describe("BusEvent look.changed -> avatar:look_changed", () => {
  test("every space with the user's avatar hears it, and later snapshots carry the new look", async () => {
    const [owner, a, b, c] = [
      await mkUser("owner"),
      await mkUser("an"),
      await mkUser("minh"),
      await mkUser("lan"),
    ];
    const first = await mkSpace(owner, [a, b, c]);
    const second = await mkSpace(owner, [a, b]);
    const elsewhere = await mkSpace(owner, [c]);
    const inFirst = await enter(first, a);
    const inSecond = await enter(second, a);
    const peerFirst = await enter(first, b);
    const peerSecond = await enter(second, b);
    const outsider = await enter(elsewhere, c);

    await updateMyLook(deps, a, { look: NEW_LOOK });

    for (const client of [inFirst, inSecond, peerFirst, peerSecond]) {
      const message = await until(() => lookChanges(client.msgs)[0]);
      expect(message).toMatchObject({ userId: a, look: NEW_LOOK });
    }
    expect(lookChanges(outsider.msgs)).toEqual([]);

    const later = await enter(first, c);
    const avatar =
      later.snapshot.type === "space:snapshot"
        ? later.snapshot.avatars.find((x) => x.userId === a)
        : undefined;
    expect(avatar?.look).toEqual(NEW_LOOK);
    for (const client of [inFirst, inSecond, peerFirst, peerSecond, outsider, later]) client.ws.close();
  });

  test("a user with no avatar anywhere sends nothing", async () => {
    const [owner, a, b] = [await mkUser("owner"), await mkUser("an"), await mkUser("minh")];
    const spaceId = await mkSpace(owner, [a, b]);
    const peer = await enter(spaceId, b);

    await updateMyLook(deps, a, { look: NEW_LOOK });
    await updateMyLook(deps, b, { look: NEW_LOOK });

    await until(() => lookChanges(peer.msgs)[0]);
    expect(lookChanges(peer.msgs).map((m) => m.userId)).toEqual([b]);
    peer.ws.close();
  });
});

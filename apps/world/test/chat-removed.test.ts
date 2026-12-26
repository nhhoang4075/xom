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
import { decodeServerMessage, encodeClientMessage } from "@xom/protocol/codec";
import { type ClientMessage, PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol/realtime";
import {
  createSpace,
  DEFAULT_CONFIG,
  type Deps,
  deleteChatMessage,
  issueConnectionToken,
} from "@xom/services";
import { SQL } from "bun";
import type { WorldConfig } from "#src/config/config.ts";
import { startWorld, type WorldServer } from "#src/server.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_world_test"}_chat_removed`;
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
      baseDir: ".data/test-world-chat-removed-objects",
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
    bus,
    userTopic: new MemoryUserTopic(),
    presenceStore: new MemoryPresenceStore(clock),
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
  const send = (message: ClientMessage) => ws.send(encodeClientMessage(message) as Uint8Array<ArrayBuffer>);
  return { ws, msgs, snapshot, send };
}

const removals = (msgs: ServerMessage[]) => msgs.filter((m) => m.type === "chat:removed");

async function sendChat(
  client: Awaited<ReturnType<typeof enter>>,
  message: { channel: "space" } | { channel: "dm"; toUserId: string },
  text: string,
): Promise<string> {
  const clientMsgId = Bun.randomUUIDv7();
  client.send({ type: "chat:send", clientMsgId, text, ...message });
  const ack = await until(() =>
    client.msgs.find((m) => m.type === "message:acked" && m.clientMsgId === clientMsgId),
  );
  if (ack.type !== "message:acked" || !ack.refId) throw new Error("no refId");
  await world.flush();
  return ack.refId;
}

describe("BusEvent chat.removed -> chat:removed", () => {
  test("deleting a space message reaches every connection of that space and no other", async () => {
    const [owner, a, b, c] = [
      await mkUser("owner"),
      await mkUser("an"),
      await mkUser("minh"),
      await mkUser("lan"),
    ];
    const spaceId = await mkSpace(owner, [a, b]);
    const elsewhere = await mkSpace(owner, [c]);
    const author = await enter(spaceId, a);
    const reader = await enter(spaceId, b);
    const outsider = await enter(elsewhere, c);
    const chatMessageId = await sendChat(author, { channel: "space" }, "sẽ xoá");

    await deleteChatMessage(deps, a, chatMessageId);

    for (const client of [author, reader]) {
      const removed = await until(() => removals(client.msgs)[0]);
      expect(removed).toMatchObject({ type: "chat:removed", chatMessageId, channel: "space" });
    }
    expect(removals(outsider.msgs)).toEqual([]);
    for (const client of [author, reader, outsider]) client.ws.close();
  });

  test("deleting a DM reaches both people only", async () => {
    const [owner, a, b, c] = [
      await mkUser("owner"),
      await mkUser("an"),
      await mkUser("minh"),
      await mkUser("lan"),
    ];
    const spaceId = await mkSpace(owner, [a, b, c]);
    const author = await enter(spaceId, a);
    const peer = await enter(spaceId, b);
    const bystander = await enter(spaceId, c);
    const chatMessageId = await sendChat(author, { channel: "dm", toUserId: b }, "riêng tư");

    await deleteChatMessage(deps, a, chatMessageId);

    for (const client of [author, peer]) {
      const removed = await until(() => removals(client.msgs)[0]);
      expect(removed).toMatchObject({ type: "chat:removed", chatMessageId, channel: "dm" });
    }
    await Bun.sleep(50);
    expect(removals(bystander.msgs)).toEqual([]);
    for (const client of [author, peer, bystander]) client.ws.close();
  });
});

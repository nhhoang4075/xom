import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { MemoryEventBus } from "@xom/adapters";
import { createDb, type Db, runMigrations, schema } from "@xom/db";
import { type BusEvent, decodeServerMessage, encodeServerMessage, type ServerMessage } from "@xom/protocol";
import { PROTOCOL_VERSION } from "@xom/protocol/realtime";
import { SQL } from "bun";
import { eq } from "drizzle-orm";
import { Conn } from "#src/connection.ts";
import { DedupCache } from "#src/dedup.ts";
import { FactWriter } from "#src/fact-writer.ts";
import { emitFocusBusEvents } from "#src/focus-bus.ts";
import { createMessageHandler } from "#src/message-handler.ts";
import { createSpaceRuntimes } from "#src/space-registry.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_world_test"}_focus`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";

let db: Db;
let closeDb: () => Promise<void>;

beforeAll(async () => {
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB}`);
  await admin.close();
  const url = ADMIN.replace(/\/[^/]*$/, `/${DB}`);
  await runMigrations(url);
  const opened = createDb(url);
  db = opened.db;
  closeDb = opened.close;
});

afterAll(async () => {
  await closeDb();
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.close();
});

async function seedSpaceAndUser(prefix: string) {
  const userId = Bun.randomUUIDv7();
  const spaceId = Bun.randomUUIDv7();
  const suffix = userId.slice(-6).replace(/[^a-z0-9]/g, "0");
  await db.insert(schema.users).values({
    id: userId,
    email: `${prefix}_${suffix}@test.local`,
    handle: `${prefix}${suffix}`,
    displayName: `${prefix} user`,
  });
  await db.transaction(async (tx) => {
    await tx.insert(schema.spaces).values({
      id: spaceId,
      name: `Space ${prefix}`,
      templateKey: "team_office",
      visibility: "private",
      createdBy: userId,
    });
    await tx.insert(schema.spaceMembers).values({
      spaceId,
      userId,
      role: "owner",
    });
  });
  return { userId, spaceId };
}

describe("world focus and rhythm handlers (without socket loopback)", () => {
  test("handles focus:start/stop, multi-tab delivery, cross-space replacement, dedup and BusEvents", async () => {
    const { userId, spaceId: spaceA } = await seedSpaceAndUser("wfocusa");
    const spaceB = Bun.randomUUIDv7();
    await db.transaction(async (tx) => {
      await tx.insert(schema.spaces).values({
        id: spaceB,
        name: "Space B",
        templateKey: "team_office",
        visibility: "private",
        createdBy: userId,
      });
      await tx.insert(schema.spaceMembers).values({ spaceId: spaceB, userId, role: "owner" });
    });

    let nowMs = 1_700_000_000_000;
    const now = () => nowMs;
    const newId = () => Bun.randomUUIDv7();
    const bus = new MemoryEventBus();
    const receivedBus: BusEvent[] = [];
    const sub = await bus.subscribe(
      { group: "test", consumer: "c1", types: ["focus.started", "focus.ended"] },
      async (ev) => {
        receivedBus.push(ev);
      },
    );

    const log = { info() {}, warn() {}, error() {} };
    const writer = new FactWriter(db, newId, log);
    writer.onWritten = (written) => emitFocusBusEvents(bus, newId, log, written);

    const dedup = new DedupCache();
    const userConns = new Map<string, Set<Conn>>();
    const inbox = new Map<Conn, ServerMessage[]>();
    const sendBytes = (conn: Conn, bytes: Uint8Array) => {
      const dec = decodeServerMessage(bytes);
      if (dec.ok) {
        const list = inbox.get(conn) ?? [];
        list.push(dec.message);
        inbox.set(conn, list);
      }
    };
    const encode = (msg: ServerMessage) => encodeServerMessage(msg);
    const sendTo = (conn: Conn, msg: ServerMessage) => sendBytes(conn, encode(msg));

    const runtimes = createSpaceRuntimes({
      db,
      log,
      newId,
      random: () => 0.5,
      now,
      writer,
      dedup,
      userConns,
      sendBytes,
      encode,
      onOutgoing: () => {},
    });
    const handle = createMessageHandler({
      db,
      log,
      now,
      dedup,
      runtimes,
      mediaGrants: {
        notify() {},
        async renew() {
          return "ok" as const;
        },
        revokeMembership() {},
        revokeAfterVisitClosed() {},
      },
      sendTo,
      reject: (conn, refType, code, extra) =>
        sendTo(conn, { type: "message:rejected", refType, code, ...extra }),
      closeConn: () => {},
    });

    const connA = new Conn(userId, spaceA, "owner", now());
    const connB = new Conn(userId, spaceB, "owner", now());
    userConns.set(userId, new Set([connA, connB]));

    await handle(connA, { type: "space:join", spaceId: spaceA, protocolVersion: PROTOCOL_VERSION });
    await handle(connB, { type: "space:join", spaceId: spaceB, protocolVersion: PROTOCOL_VERSION });

    const startId = "11111111-1111-7111-8111-111111111111";
    await handle(connA, { type: "focus:start", clientMsgId: startId, rhythm: "free" });
    const ack1 = inbox.get(connA)?.find((m) => m.type === "message:acked");
    expect(ack1?.type).toBe("message:acked");
    expect(inbox.get(connB)?.some((m) => m.type === "focus:started")).toBe(true);

    await handle(connA, { type: "focus:start", clientMsgId: startId, rhythm: "free" });
    expect(inbox.get(connA)?.filter((m) => m.type === "message:acked")).toHaveLength(2);
    expect(inbox.get(connA)?.filter((m) => m.type === "message:rejected")).toHaveLength(0);

    nowMs += 15 * 60_000;
    await handle(connB, {
      type: "focus:start",
      clientMsgId: "22222222-2222-7222-8222-222222222222",
      rhythm: "25_5",
    });
    const replacedEnded = inbox.get(connA)?.find((m) => m.type === "focus:ended");
    expect(replacedEnded).toMatchObject({ type: "focus:ended", reason: "replaced", focusedMinutes: 15 });

    nowMs += 25 * 60_000;
    await handle(connB, { type: "focus:stop", clientMsgId: "33333333-3333-7333-8333-333333333333" });

    await writer.flush();
    await Bun.sleep(20);
    await sub.stop();

    const startedEvents = receivedBus.filter((e) => e.type === "focus.started");
    const endedEvents = receivedBus.filter((e) => e.type === "focus.ended");
    expect(startedEvents).toHaveLength(2);
    expect(endedEvents).toHaveLength(2);

    const dbRows = await db
      .select()
      .from(schema.focusSessions)
      .where(eq(schema.focusSessions.userId, userId));
    expect(dbRows).toHaveLength(2);
    expect(dbRows.every((r) => r.endedAt !== null)).toBe(true);
  });
});

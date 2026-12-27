import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  FakeClock,
  FakeMediaProvider,
  MemoryEventBus,
  MemoryPresenceStore,
  MemoryUserTopic,
} from "@xom/adapters";
import { SpaceSim, TEST_MAP_DATA, TICK_MS } from "@xom/core/sim";
import { createDb, type Db, runMigrations, schema } from "@xom/db";
import { type BusEvent, decodeServerMessage, encodeServerMessage, type ServerMessage } from "@xom/protocol";
import { PROTOCOL_VERSION } from "@xom/protocol/realtime";
import { markFocusEndEventPublished } from "@xom/services";
import { SQL } from "bun";
import { eq } from "drizzle-orm";
import { Conn } from "#src/connection.ts";
import { DedupCache } from "#src/dedup.ts";
import { FactWriter } from "#src/fact-writer.ts";
import { emitFocusBusEvents } from "#src/focus-bus.ts";
import { createMessageHandler } from "#src/message-handler.ts";
import { createPresenceWriter } from "#src/presence-writer.ts";
import { createSpaceRuntimes, SPACE_DISPOSE_GRACE_MS, type SpaceRuntime } from "#src/space-registry.ts";
import { TableTennisSpectators } from "#src/table-tennis-spectators.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_world_test"}_focus`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const focusBusRetry = { clock: new FakeClock(), retrySleep: async () => {}, random: () => 0.5 };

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
  test("keeps an empty runtime alive while its focus session is in disconnect grace", () => {
    const userId = Bun.randomUUIDv7();
    const spaceId = Bun.randomUUIDv7();
    const t0 = 1_700_100_000_000;
    const sim = new SpaceSim({
      spaceId,
      map: TEST_MAP_DATA,
      newId: () => Bun.randomUUIDv7(),
      random: () => 0.5,
    });
    sim.join(
      {
        userId,
        handle: "focus-runtime",
        displayName: "Focus Runtime",
        look: {
          body: { itemKey: "body_01" },
          outfit: { itemKey: "outfit_01", variant: "01" },
          hair: { itemKey: "hair_01", variant: "01" },
        },
        role: "member",
      },
      t0,
    );
    sim.handle(userId, { type: "focus:start", clientMsgId: Bun.randomUUIDv7(), rhythm: "free" }, t0);
    const disconnectedAt = t0 + 1000;
    sim.disconnect(userId, disconnectedAt);
    sim.tick(disconnectedAt + 31_000);
    expect(sim.avatarCount).toBe(0);

    const log = { info() {}, warn() {}, error() {} };
    const writer = new FactWriter(db, log);
    const runtimes = createSpaceRuntimes({
      db,
      log,
      newId: () => Bun.randomUUIDv7(),
      random: () => 0.5,
      now: () => t0,
      writer,
      dedup: new DedupCache(),
      userTopic: new MemoryUserTopic(),
      userConns: new Map(),
      sendBytes() {},
      encode: (message) => encodeServerMessage(message),
      onOutgoing() {},
    });
    const runtime: SpaceRuntime = {
      spaceId,
      sim,
      spectators: new TableTennisSpectators(encodeServerMessage, () => {}),
      conns: new Map(),
      known: new Set([userId]),
      persistedZoneIds: new Set(),
      zoneVisits: new Map(),
      emptySince: null,
      pendingJoins: 0,
      residents: new Map(),
      residentUserIds: new Set(),
    };
    runtimes.ready.set(spaceId, runtime);

    const emptyAt = disconnectedAt + 31_000;
    runtimes.disposeIdle(emptyAt);
    runtimes.disposeIdle(emptyAt + SPACE_DISPOSE_GRACE_MS + 1);
    expect(runtimes.ready.has(spaceId)).toBe(true);

    runtimes.emit(runtime, sim.tick(disconnectedAt + 2 * 60_000 + 1), disconnectedAt + 2 * 60_000 + 1);
    const endedAt = disconnectedAt + 2 * 60_000 + 1;
    runtimes.disposeIdle(endedAt);
    runtimes.disposeIdle(endedAt + SPACE_DISPOSE_GRACE_MS + 1);
    expect(runtimes.ready.has(spaceId)).toBe(false);
  });

  test("publishes focus.ended after stale database recovery", async () => {
    const bus = new MemoryEventBus();
    const received: BusEvent[] = [];
    const sub = await bus.subscribe(
      { group: "stale-focus-test", consumer: "c1", types: ["focus.ended"] },
      async (ev) => {
        received.push(ev);
      },
    );
    const startedAt = 1_700_000_000_000;
    const endedAt = startedAt + 35 * 60_000;
    await emitFocusBusEvents(
      bus,
      () => Bun.randomUUIDv7(),
      { info() {}, warn() {}, error() {} },
      [
        {
          spaceId: Bun.randomUUIDv7(),
          fact: {
            kind: "focus_ended",
            focusSessionId: Bun.randomUUIDv7(),
            userId: Bun.randomUUIDv7(),
            rhythm: "25_5",
            startedAt,
            endedAt,
            focusedSeconds: 30 * 60,
            focusedMinutes: 30,
            reason: "disconnected",
          },
        },
      ],
      focusBusRetry,
      async () => {},
    );
    await Bun.sleep(20);
    await sub.stop();
    expect(received[0]).toMatchObject({
      type: "focus.ended",
      t: endedAt,
      data: { focusedMinutes: 30, reason: "disconnected" },
    });
  });

  test("handles focus confirm and stop across spaces, replacement, dedup and BusEvents", async () => {
    const { userId, spaceId: spaceA } = await seedSpaceAndUser("wfocusa");
    await db.insert(schema.userSettings).values({ userId, settings: { privacy: { showFocusing: false } } });
    const spaceB = Bun.randomUUIDv7();
    const zoneB = Bun.randomUUIDv7();
    await db.transaction(async (tx) => {
      await tx.insert(schema.spaces).values({
        id: spaceB,
        name: "Space B",
        templateKey: "club_house",
        visibility: "private",
        createdBy: userId,
      });
      await tx.insert(schema.spaceMembers).values({ spaceId: spaceB, userId, role: "owner" });
      await tx.insert(schema.zones).values({
        id: zoneB,
        spaceId: spaceB,
        zoneKey: "meeting-a",
        name: "Meeting A",
        privacy: "open",
        mode: "talk",
      });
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
    const writer = new FactWriter(db, log);
    writer.onWritten = (written) =>
      emitFocusBusEvents(bus, newId, log, written, focusBusRetry, (focusSessionId) =>
        markFocusEndEventPublished({ db }, focusSessionId),
      );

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
      userTopic: new MemoryUserTopic(),
      userConns,
      sendBytes,
      encode,
      onOutgoing: () => {},
    });
    const handle = createMessageHandler({
      db,
      log,
      now,
      presenceWriter: createPresenceWriter({ store: new MemoryPresenceStore(new FakeClock()), log, now }),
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
      media: new FakeMediaProvider(),
      sendTo,
      reject: (conn, refType, code, extra) =>
        sendTo(conn, { type: "message:rejected", refType, code, ...extra }),
      closeConn: () => {},
    });

    let connA = new Conn(userId, spaceA, "owner", now());
    const connB = new Conn(userId, spaceB, "owner", now());
    userConns.set(userId, new Set([connA, connB]));

    await handle(connA, { type: "space:join", spaceId: spaceA, protocolVersion: PROTOCOL_VERSION });
    await handle(connB, { type: "space:join", spaceId: spaceB, protocolVersion: PROTOCOL_VERSION });

    const startId = "11111111-1111-7111-8111-111111111111";
    await handle(connA, { type: "focus:start", clientMsgId: startId, rhythm: "free" });
    const ack1 = inbox.get(connA)?.find((m) => m.type === "message:acked");
    expect(ack1?.type).toBe("message:acked");
    expect(inbox.get(connB)?.some((m) => m.type === "focus:started")).toBe(true);
    expect(runtimes.ready.get(spaceA)?.sim.avatarOf(userId)?.presence.activity).toBeNull();

    await handle(connA, { type: "focus:start", clientMsgId: startId, rhythm: "free" });
    expect(inbox.get(connA)?.filter((m) => m.type === "message:acked")).toHaveLength(2);
    expect(inbox.get(connA)?.filter((m) => m.type === "message:rejected")).toHaveLength(0);
    const secondStart = newId();
    await handle(connA, { type: "focus:start", clientMsgId: secondStart, rhythm: "50_10" });
    expect(inbox.get(connA)?.at(-1)).toMatchObject({
      type: "message:rejected",
      clientMsgId: secondStart,
      code: "focus_active",
    });
    expect(connA.runtime?.sim.activeFocusSessionId(userId)).toBe(ack1?.refId);

    const runtimeB = runtimes.ready.get(spaceB);
    if (!runtimeB) throw new Error("space B runtime missing");
    const movementStartedAt = nowMs;
    for (let tick = 1; tick <= 120 && !runtimeB.sim.occupantsOf(zoneB).includes(userId); tick++) {
      const inCorridor = (runtimeB.sim.avatarOf(userId)?.y ?? 0) >= 100;
      await handle(
        connB,
        inCorridor
          ? { type: "avatar:move", tick, dx: 1, dy: 0, dir: "right" }
          : { type: "avatar:move", tick, dx: 0, dy: 1, dir: "down" },
      );
      nowMs = movementStartedAt + Math.round(tick * TICK_MS);
      runtimes.emit(runtimeB, runtimeB.sim.tick(nowMs), nowMs);
    }
    expect(runtimeB.sim.occupantsOf(zoneB)).toContain(userId);
    const runtimeA = connA.runtime;
    if (!runtimeA) throw new Error("space A runtime missing");
    nowMs += 60 * 60_000;
    runtimes.emit(runtimeA, runtimeA.sim.tick(nowMs), nowMs);
    const pendingCheck = inbox.get(connA)?.find((m) => m.type === "focus:check");
    if (!pendingCheck) throw new Error("focus check not routed to tab A");
    const disconnectedAt = nowMs;
    runtimes.emit(runtimeA, runtimeA.sim.disconnect(userId, nowMs), nowMs);
    runtimeA.conns.delete(userId);
    userConns.get(userId)?.delete(connA);
    inbox.set(connB, []);
    nowMs += 60_000;
    await handle(connB, {
      type: "rhythm:start",
      clientMsgId: "66666666-6666-7666-8666-666666666666",
      rhythm: "25_5",
    });
    const joinedRhythmFocus = inbox
      .get(connB)
      ?.filter((m) => m.type === "focus:started")
      .at(-1);
    expect(joinedRhythmFocus).toMatchObject({
      type: "focus:started",
      focusSession: {
        focusSessionId: ack1?.type === "message:acked" ? ack1.refId : undefined,
        rhythm: "25_5",
      },
    });
    expect(inbox.get(connB)?.find((m) => m.type === "focus:check")).toMatchObject({
      focusSessionId: pendingCheck.focusSessionId,
      checkId: pendingCheck.checkId,
      deadline: pendingCheck.deadline,
    });
    nowMs = disconnectedAt + 2 * 60_000 + 1;
    runtimes.emit(runtimeA, runtimeA.sim.tick(nowMs), nowMs);
    runtimes.emit(runtimeB, runtimeB.sim.tick(nowMs), nowMs);
    expect(runtimeA.sim.hasActiveFocus(userId)).toBe(false);
    expect(runtimeB.sim.activeFocusSessionId(userId)).toBe(pendingCheck.focusSessionId);
    await handle(connB, { type: "rhythm:leave", clientMsgId: "77777777-7777-7777-8777-777777777777" });
    expect(
      inbox
        .get(connB)
        ?.filter((m) => m.type === "focus:started")
        .at(-1),
    ).toMatchObject({
      type: "focus:started",
      focusSession: { rhythm: "free", zoneRhythmZoneId: null },
    });

    connA = new Conn(userId, spaceA, "owner", now());
    userConns.get(userId)?.add(connA);
    await handle(connA, { type: "space:join", spaceId: spaceA, protocolVersion: PROTOCOL_VERSION });
    await handle(connA, {
      type: "focus:confirm",
      focusSessionId: pendingCheck.focusSessionId,
      checkId: newId(),
    });
    expect(inbox.get(connA)?.at(-1)).toMatchObject({
      type: "message:rejected",
      refType: "focus:confirm",
      code: "conflict",
    });
    expect(inbox.get(connB)?.some((m) => m.type === "message:rejected")).toBe(false);
    await handle(connA, {
      type: "focus:confirm",
      focusSessionId: pendingCheck.focusSessionId,
      checkId: pendingCheck.checkId,
    });
    nowMs += 60_000;
    const stopId = newId();
    await handle(connA, { type: "focus:stop", clientMsgId: stopId });
    expect(inbox.get(connA)?.some((m) => m.type === "focus:ended" && m.reason === "stopped")).toBe(true);
    expect(inbox.get(connA)?.at(-1)).toMatchObject({
      type: "message:acked",
      clientMsgId: stopId,
      refId: pendingCheck.focusSessionId,
    });
    expect(inbox.get(connB)?.some((m) => m.type === "message:acked" && m.clientMsgId === stopId)).toBe(false);

    nowMs += 60_000;
    await handle(connA, {
      type: "focus:start",
      clientMsgId: "44444444-4444-7444-8444-444444444444",
      rhythm: "free",
    });
    nowMs += 15 * 60_000;
    await handle(connB, {
      type: "focus:start",
      clientMsgId: "22222222-2222-7222-8222-222222222222",
      rhythm: "25_5",
    });
    const replacedEnded = inbox.get(connA)?.find((m) => m.type === "focus:ended" && m.reason === "replaced");
    expect(replacedEnded).toMatchObject({ type: "focus:ended", reason: "replaced", focusedMinutes: 15 });

    nowMs += 25 * 60_000;
    await handle(connB, { type: "focus:stop", clientMsgId: "55555555-5555-7555-8555-555555555555" });

    await writer.flush();
    await Bun.sleep(20);
    await sub.stop();

    const startedEvents = receivedBus.filter((e) => e.type === "focus.started");
    const endedEvents = receivedBus.filter((e) => e.type === "focus.ended");
    expect(startedEvents).toHaveLength(3);
    expect(endedEvents).toHaveLength(3);

    const dbRows = await db
      .select()
      .from(schema.focusSessions)
      .where(eq(schema.focusSessions.userId, userId));
    expect(dbRows).toHaveLength(3);
    expect(dbRows.every((r) => r.endedAt !== null)).toBe(true);
  });

  test("publishes the replaced end before the new start when the old session only exists in the database", async () => {
    const { userId, spaceId } = await seedSpaceAndUser("orphanfocus");
    const startedAt = 1_700_000_000_000;
    const now = startedAt + 20 * 60_000;
    const oldId = Bun.randomUUIDv7();
    const newId = Bun.randomUUIDv7();
    await db
      .insert(schema.focusSessions)
      .values({ id: oldId, userId, spaceId, startedAt: new Date(startedAt) });
    const bus = new MemoryEventBus();
    const received: BusEvent[] = [];
    const sub = await bus.subscribe(
      { group: "orphan-focus-test", consumer: "c1", types: ["focus.ended", "focus.started"] },
      async (event) => {
        received.push(event);
      },
    );
    const log = { info() {}, warn() {}, error() {} };
    const writer = new FactWriter(db, log);
    writer.onWritten = (written) =>
      emitFocusBusEvents(
        bus,
        () => Bun.randomUUIDv7(),
        log,
        written,
        focusBusRetry,
        (focusSessionId) => markFocusEndEventPublished({ db }, focusSessionId),
      );
    const start = {
      spaceId,
      fact: {
        kind: "focus_started",
        focusSessionId: newId,
        userId,
        rhythm: "free",
        zoneId: null,
        rhythmAnchorAt: now,
        startedAt: now,
      },
    } as const;
    try {
      writer.enqueue([start]);
      await writer.flush();
      writer.enqueue([start]);
      await writer.flush();
      expect(received).toMatchObject([
        {
          type: "focus.ended",
          spaceId,
          data: { focusSessionId: oldId, reason: "replaced", focusedMinutes: 20 },
        },
        { type: "focus.started", spaceId, data: { focusSessionId: newId } },
      ]);
    } finally {
      await sub.stop();
    }
  });
});

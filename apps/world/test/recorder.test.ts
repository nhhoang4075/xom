import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import {
  ConsoleMailer,
  DiskObjectStore,
  EddsaTokenSigner,
  FakeClock,
  FakeCollabGateway,
  FakeHumanCheck,
  FakeIdentityProvider,
  FakeMediaProvider,
  FakeRecorder,
  MemoryEventBus,
  MemoryPresenceStore,
  MemoryRateLimiter,
  MemoryUserTopic,
  randomIds,
} from "@xom/adapters";
import { RECORDING_EGRESS_CHECK_AFTER_MS } from "@xom/core/rules";
import { TICK_MS } from "@xom/core/sim";
import { createDb, runMigrations, schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { decodeServerMessage, encodeClientMessage } from "@xom/protocol/codec";
import {
  type ClientMessage,
  PROTOCOL_VERSION,
  RECORDING_MAX_MS,
  type ServerMessage,
} from "@xom/protocol/realtime";
import { createSpace, DEFAULT_CONFIG, type Deps, issueConnectionToken } from "@xom/services";
import { SQL } from "bun";
import { eq } from "drizzle-orm";
import type { WorldConfig } from "#src/config/config.ts";
import { startWorld, type WorldServer } from "#src/server.ts";
import { RECORDER_DECLINER_REMOVAL_TIMEOUT_MS } from "#src/zone-recorder.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_world_test"}_recorder`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const ORIGIN = "http://web.test";
const { users, spaceMembers, zones, items, spaceItems, recordings, meetups } = schema;

let deps: Deps;
let world: WorldServer;
let recorder: FakeRecorder;
let media: FakeMediaProvider;
let close: () => Promise<void>;
const removalTimeouts: (() => void)[] = [];
const clock = new FakeClock(new Date("2026-12-13T03:00:00.000Z"));
const quiet = { info() {}, warn() {}, error() {} };
const eventBus = new MemoryEventBus();
const published: BusEvent[] = [];

beforeAll(async () => {
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB}`);
  await admin.close();
  const url = ADMIN.replace(/\/[^/]*$/, `/${DB}`);
  await runMigrations(url);
  const c = createDb(url);
  close = c.close;
  const objectStore = new DiskObjectStore({
    baseDir: ".data/test-world-recorder-objects",
    apiOrigin: "http://localhost:3001",
    secret: "world-test-object-secret-123456",
    clock,
  });
  recorder = new FakeRecorder(objectStore);
  media = new FakeMediaProvider();
  deps = {
    db: c.db,
    clock,
    ids: randomIds,
    mailer: new ConsoleMailer(() => {}),
    humanCheck: new FakeHumanCheck(),
    media,
    identity: new FakeIdentityProvider(),
    signer: EddsaTokenSigner.ephemeral(clock),
    objectStore,
    rateLimiter: new MemoryRateLimiter(clock),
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
  await eventBus.subscribe({ group: "recorder-test", consumer: "probe" }, async (event) => {
    published.push(event);
  });
  world = await startWorld({
    config: {
      appEnv: "test",
      databaseUrl: url,
      port: 0,
      webOrigin: ORIGIN,
      instance: "world-recorder-test",
    } satisfies WorldConfig,
    db: c.db,
    clock,
    media: new FakeMediaProvider(),
    presenceStore: new MemoryPresenceStore(clock),
    recorder,
    userTopic: new MemoryUserTopic(),
    bus: eventBus,
    timers: false,
    sleep: (ms) =>
      ms === RECORDER_DECLINER_REMOVAL_TIMEOUT_MS
        ? new Promise<void>((resolve) => removalTimeouts.push(() => resolve()))
        : Bun.sleep(ms),
    logger: quiet,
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

interface Env {
  spaceId: string;
  owner: string;
  a: string;
  b: string;
  meeting: string;
  recorderId: string;
}

async function mkEnv(): Promise<Env> {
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
  if (!meeting) throw new Error("createSpace did not create zone meeting-a");
  await deps.db
    .insert(items)
    .values({
      itemKey: "recorder",
      kind: "furniture",
      function: "recorder",
      name: "Máy quay",
      footprintW: 1,
      footprintH: 1,
    })
    .onConflictDoNothing();
  const recorderId = Bun.randomUUIDv7();
  await deps.db
    .insert(spaceItems)
    .values({ id: recorderId, spaceId: space.spaceId, itemKey: "recorder", zoneId: meeting, tx: 16, ty: 4 });
  return { spaceId: space.spaceId, owner, a, b, meeting, recorderId };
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

async function walkIntoMeeting(c: Client, env: Env, userId: string) {
  await drive(c, 0, 1, () => yOf(c) >= 100);
  await drive(c, 1, 0, () =>
    c.of("zone:entered").some((m) => m.userId === userId && m.zoneId === env.meeting),
  );
}

const cid = () => crypto.randomUUID();
const rowOf = async (id: string) => {
  const [row] = await deps.db.select().from(recordings).where(eq(recordings.id, id));
  return row;
};
const publishedOf = (type: BusEvent["type"], recordingId: string) =>
  published.filter((e) => e.type === type && "recordingId" in e.data && e.data.recordingId === recordingId);

async function startRecording(env: Env) {
  const O = await enter(env, env.owner);
  const A = await enter(env, env.a);
  await walkIntoMeeting(O, env, env.owner);
  await walkIntoMeeting(A, env, env.a);
  const requestId = cid();
  O.send({ type: "recorder:request", clientMsgId: requestId, spaceItemId: env.recorderId });
  const acked = await O.waitFor("message:acked", (m) => m.clientMsgId === requestId);
  const recordingId = acked.refId ?? "";
  await A.waitFor("recorder:consent_requested", (m) => m.recordingId === recordingId);
  return { O, A, recordingId };
}

describe("recorder (spec/04 §11a)", () => {
  test("the join snapshot includes the built-in meeting room B recorder", async () => {
    const owner = await mkUser("snapshot");
    const space = await createSpace(deps, owner, {
      name: "Recorder snapshot",
      templateKey: "team_office",
      visibility: "private",
      description: "",
    });
    const camera = (
      await deps.db.select().from(spaceItems).where(eq(spaceItems.spaceId, space.spaceId))
    ).find((item) => item.templateObjectKey === "meeting-b-recorder");
    if (!camera) throw new Error("createSpace did not create the built-in meeting room B recorder");

    const client = await enter({ spaceId: space.spaceId }, owner);
    const snapshot = client.of("space:snapshot")[0];
    if (!snapshot) throw new Error("World did not send a space snapshot");
    expect(snapshot.spaceItems).toContainEqual({
      spaceItemId: camera.id,
      itemKey: "recorder",
      function: "recorder",
      tx: 16,
      ty: 5,
      dir: "down",
      zoneId: camera.zoneId,
      stored: false,
      level: 1,
      builtin: true,
      placedBy: null,
      state: null,
    });
  });

  test("ask, agree, record, stop and finish", async () => {
    const env = await mkEnv();
    const { O, A, recordingId } = await startRecording(env);

    const pending = await A.waitFor("recorder:state", (m) => m.recording?.status === "pending");
    expect(pending).toMatchObject({ zoneId: env.meeting, spaceItemId: env.recorderId, reason: null });
    await until(async () => (await rowOf(recordingId)) !== undefined);
    expect(await rowOf(recordingId)).toMatchObject({
      status: "pending",
      startedBy: env.owner,
      zoneId: env.meeting,
      spaceItemId: env.recorderId,
      objectKey: `spaces/${env.spaceId}/recordings/${recordingId}.mp4`,
    });

    const consentId = cid();
    A.send({ type: "recorder:consent", clientMsgId: consentId, recordingId, accept: true });
    await A.waitFor("message:acked", (m) => m.clientMsgId === consentId);
    const rec = await O.waitFor("recorder:state", (m) => m.recording?.status === "recording");
    expect(rec.recording).toMatchObject({ recordingId, byUserId: env.owner });

    const live = await rowOf(recordingId);
    expect(live).toMatchObject({ status: "recording" });
    expect(live?.egressId).toBeTruthy();
    expect(live?.startedAt).toBeInstanceOf(Date);
    await world.flush();
    await eventually(() => expect(publishedOf("recording.started", recordingId)).toHaveLength(1));

    const stopId = cid();
    O.send({ type: "recorder:stop", clientMsgId: stopId, spaceItemId: env.recorderId });
    await O.waitFor("message:acked", (m) => m.clientMsgId === stopId);
    const stopped = await A.waitFor("recorder:state", (m) => m.recording === null && m.reason === "stopped");
    expect(stopped.spaceItemId).toBe(env.recorderId);
    expect(await rowOf(recordingId)).toMatchObject({ status: "processing", endReason: "stopped" });
    await world.flush();
    await eventually(() => {
      const stoppedEvents = publishedOf("recording.stopped", recordingId);
      expect(stoppedEvents).toHaveLength(1);
      expect(stoppedEvents[0]?.data).toMatchObject({ reason: "stopped", byUserId: env.owner });
    });

    await eventBus.publish({
      busEventId: Bun.randomUUIDv7(),
      type: "recording.egress_ended",
      v: 1,
      t: clock.now().getTime(),
      spaceId: env.spaceId,
      data: {
        recordingId,
        egressId: live?.egressId ?? "",
        outcome: "complete",
        sizeBytes: 4_000_000,
        durationMs: 90_000,
      },
    });
    await until(async () => (await rowOf(recordingId))?.status === "ready");
    expect(await rowOf(recordingId)).toMatchObject({
      status: "ready",
      sizeBytes: 4_000_000,
      durationMs: 90_000,
      endReason: "stopped",
    });
  });

  test("three failed stops clear REC and log cleanup identifiers without provider errors", async () => {
    const env = await mkEnv();
    const { O, A, recordingId } = await startRecording(env);
    A.send({ type: "recorder:consent", clientMsgId: cid(), recordingId, accept: true });
    await O.waitFor("recorder:state", (m) => m.recording?.status === "recording");
    const egressId = (await rowOf(recordingId))?.egressId;
    if (!egressId) throw new Error("Missing egress id");
    const stop = spyOn(recorder, "stop").mockRejectedValue(new Error("fixture-secret"));
    const errors = spyOn(quiet, "error");
    try {
      O.send({ type: "recorder:stop", clientMsgId: cid(), spaceItemId: env.recorderId });
      await A.waitFor("recorder:state", (m) => m.recording === null && m.reason === "stopped");
      expect(stop).toHaveBeenCalledTimes(3);
      expect(await rowOf(recordingId)).toMatchObject({ status: "processing", endReason: "stopped" });
      expect(errors).toHaveBeenCalledWith(expect.stringContaining(recordingId));
      expect(errors).toHaveBeenCalledWith(expect.stringContaining(egressId));
      expect(errors.mock.calls.flat().map(String).join(" ")).not.toContain("fixture-secret");
    } finally {
      errors.mockRestore();
      stop.mockRestore();
    }
  });

  test("a refusal is removed from the media room before the recording starts", async () => {
    const env = await mkEnv();
    const { O, A, recordingId } = await startRecording(env);
    const removalStarted = Promise.withResolvers<void>();
    const releaseRemoval = Promise.withResolvers<void>();
    const removeOriginal = media.removeParticipant.bind(media);
    const remove = spyOn(media, "removeParticipant").mockImplementation(async (request) => {
      if (request.mediaRoom === `zone-${env.meeting}` && request.identity === env.a) {
        removalStarted.resolve();
        await releaseRemoval.promise;
      }
      await removeOriginal(request);
    });
    const startOriginal = recorder.startZoneRecording.bind(recorder);
    const start = spyOn(recorder, "startZoneRecording").mockImplementation((request) =>
      startOriginal(request),
    );
    const id = cid();
    try {
      A.send({ type: "recorder:consent", clientMsgId: id, recordingId, accept: false });
      await A.waitFor("message:acked", (m) => m.clientMsgId === id);
      const blocked = await A.waitFor("zone:blocked", (m) => m.zoneId === env.meeting);
      expect(blocked).toMatchObject({ reason: "recording", canKnock: false });
      await O.waitFor("zone:left", (m) => m.userId === env.a && m.zoneId === env.meeting);
      await removalStarted.promise;
      await Bun.sleep(20);
      expect(start).not.toHaveBeenCalled();
      releaseRemoval.resolve();
      for (const resolve of removalTimeouts.splice(0)) resolve();
      await O.waitFor("recorder:state", (m) => m.recording?.status === "recording");
      expect(start).toHaveBeenCalledTimes(1);
      expect(await rowOf(recordingId)).toMatchObject({ status: "recording" });
      expect(O.of("recorder:state").some((m) => m.recording === null)).toBe(false);
    } finally {
      releaseRemoval.resolve();
      for (const resolve of removalTimeouts.splice(0)) resolve();
      start.mockRestore();
      remove.mockRestore();
    }
  });

  test("an unconfirmed decliner removal fails without starting Egress", async () => {
    const env = await mkEnv();
    const { O, A, recordingId } = await startRecording(env);
    const removalStarted = Promise.withResolvers<void>();
    const releaseRemoval = Promise.withResolvers<void>();
    const removeOriginal = media.removeParticipant.bind(media);
    const remove = spyOn(media, "removeParticipant").mockImplementation(async (request) => {
      if (request.mediaRoom === `zone-${env.meeting}` && request.identity === env.a) {
        removalStarted.resolve();
        await releaseRemoval.promise;
      }
      await removeOriginal(request);
    });
    const start = spyOn(recorder, "startZoneRecording");
    try {
      A.send({ type: "recorder:consent", clientMsgId: cid(), recordingId, accept: false });
      await removalStarted.promise;
      await until(async () => removalTimeouts.length > 0);
      removalTimeouts.shift()?.();
      const failed = await O.waitFor("recorder:state", (m) => m.recording === null && m.reason === "failed");
      expect(failed.spaceItemId).toBe(env.recorderId);
      expect(start).not.toHaveBeenCalled();
      expect(await rowOf(recordingId)).toMatchObject({
        status: "failed",
        endReason: "failed",
        egressId: null,
      });
    } finally {
      releaseRemoval.resolve();
      for (const resolve of removalTimeouts.splice(0)) resolve();
      start.mockRestore();
      remove.mockRestore();
    }
  });

  test("the requester leaving before REC cancels with reason requester_left", async () => {
    const env = await mkEnv();
    const { O, A, recordingId } = await startRecording(env);
    O.send({ type: "space:leave" });
    await A.waitFor("avatar:left", (m) => m.userId === env.owner);
    await tick(2);
    const state = await A.waitFor(
      "recorder:state",
      (m) => m.recording === null && m.reason === "requester_left",
    );
    expect(state.spaceItemId).toBe(env.recorderId);
    await until(async () => (await rowOf(recordingId))?.status === "cancelled");
    expect(await rowOf(recordingId)).toMatchObject({
      status: "cancelled",
      endReason: "requester_left",
      endedAt: null,
    });
  });

  test("the requester leaving while egress starts cancels without announcing REC", async () => {
    const env = await mkEnv();
    const { O, A, recordingId } = await startRecording(env);
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const startOriginal = recorder.startZoneRecording.bind(recorder);
    const start = spyOn(recorder, "startZoneRecording").mockImplementation(async (request) => {
      entered.resolve();
      await release.promise;
      return startOriginal(request);
    });
    const stop = spyOn(recorder, "stop");
    try {
      A.send({ type: "recorder:consent", clientMsgId: cid(), recordingId, accept: true });
      await entered.promise;
      O.send({ type: "space:leave" });
      await A.waitFor("avatar:left", (m) => m.userId === env.owner);
      release.resolve();
      await A.waitFor("recorder:state", (m) => m.recording === null && m.reason === "requester_left");
      const row = await rowOf(recordingId);
      expect(row).toMatchObject({ status: "cancelled", endReason: "requester_left", startedAt: null });
      expect(row?.egressId).toBeTruthy();
      expect(stop).toHaveBeenCalledWith(row?.egressId);
      expect(A.of("recorder:state").some((m) => m.recording?.status === "recording")).toBe(false);
      expect(publishedOf("recording.started", recordingId)).toHaveLength(0);
    } finally {
      release.resolve();
      start.mockRestore();
      stop.mockRestore();
    }
  });

  test("an egress with an unconfirmed stop remains discoverable until its report arrives", async () => {
    const env = await mkEnv();
    const { O, A, recordingId } = await startRecording(env);
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const startOriginal = recorder.startZoneRecording.bind(recorder);
    const start = spyOn(recorder, "startZoneRecording").mockImplementation(async (request) => {
      entered.resolve();
      await release.promise;
      return startOriginal(request);
    });
    const stop = spyOn(recorder, "stop").mockRejectedValue(new Error("fixture-secret"));
    const errors = spyOn(quiet, "error");
    try {
      A.send({ type: "recorder:consent", clientMsgId: cid(), recordingId, accept: true });
      await entered.promise;
      O.send({ type: "space:leave" });
      await A.waitFor("avatar:left", (m) => m.userId === env.owner);
      release.resolve();
      await A.waitFor("recorder:state", (m) => m.recording === null && m.reason === "requester_left");
      await until(async () => (await rowOf(recordingId))?.status === "processing");
      const row = await rowOf(recordingId);
      if (!row) throw new Error("World did not keep the recording row for egress checks");
      expect(row).toMatchObject({ status: "processing", endReason: "requester_left" });
      expect(row.egressId).toBeTruthy();
      expect(row.startedAt).toBeInstanceOf(Date);
      expect(errors.mock.calls.flat().map(String).join(" ")).not.toContain("fixture-secret");

      clock.advance(RECORDING_EGRESS_CHECK_AFTER_MS + 1_000);
      const egressId = row.egressId ?? "";
      const status = spyOn(recorder, "getEgressStatus").mockResolvedValue({
        egressId,
        roomName: `zone-${env.meeting}`,
        kind: "complete",
        objectKey: row.objectKey,
        sizeBytes: 1n,
        durationNs: 1_000_000_000n,
      });
      try {
        expect(await world.checkRecordingEgress()).toBe(1);
        expect(status).toHaveBeenCalledWith(egressId);
        expect(await rowOf(recordingId)).toMatchObject({ status: "ready", endReason: "requester_left" });
      } finally {
        status.mockRestore();
      }
      expect(publishedOf("recording.started", recordingId)).toHaveLength(0);
    } finally {
      release.resolve();
      errors.mockRestore();
      stop.mockRestore();
      start.mockRestore();
    }
  });

  test("a member who is not hosting a live event cannot ask", async () => {
    const env = await mkEnv();
    const A = await enter(env, env.a);
    await walkIntoMeeting(A, env, env.a);
    const id = cid();
    A.send({ type: "recorder:request", clientMsgId: id, spaceItemId: env.recorderId });
    const rejected = await A.waitFor("message:rejected", (m) => m.clientMsgId === id);
    expect(rejected.code).toBe("forbidden");

    const now = clock.now();
    await deps.db.insert(meetups).values({
      spaceId: env.spaceId,
      zoneId: env.meeting,
      hostId: env.a,
      title: "Họp nhóm",
      startsAt: new Date(now.getTime() - 60_000),
      endsAt: new Date(now.getTime() + 3_600_000),
    });
    clock.advance(10_001);
    const again = cid();
    A.send({ type: "recorder:request", clientMsgId: again, spaceItemId: env.recorderId });
    const acked = await A.waitFor("message:acked", (m) => m.clientMsgId === again);
    expect(acked.refId).toBeTruthy();
  });

  test("a newcomer is blocked while recording and enters after agreeing", async () => {
    const env = await mkEnv();
    const { A, recordingId } = await startRecording(env);
    const consentId = cid();
    A.send({ type: "recorder:consent", clientMsgId: consentId, recordingId, accept: true });
    await A.waitFor("recorder:state", (m) => m.recording?.status === "recording");

    const B = await enter(env, env.b);
    await drive(B, 0, 1, () => yOf(B) >= 100);
    await drive(B, 1, 0, () => B.of("zone:blocked").length > 0);
    expect(B.of("zone:blocked")[0]).toMatchObject({
      zoneId: env.meeting,
      reason: "recording",
      canKnock: false,
    });
    await B.waitFor("recorder:consent_requested", (m) => m.recordingId === recordingId);

    const accept = cid();
    B.send({ type: "recorder:consent", clientMsgId: accept, recordingId, accept: true });
    await B.waitFor("message:acked", (m) => m.clientMsgId === accept);
    await drive(B, 1, 0, () =>
      B.of("zone:entered").some((m) => m.userId === env.b && m.zoneId === env.meeting),
    );
  });

  test("the egress check finishes a stopped recording whose webhook never came", async () => {
    const env = await mkEnv();
    const { O, A, recordingId } = await startRecording(env);
    A.send({ type: "recorder:consent", clientMsgId: cid(), recordingId, accept: true });
    await O.waitFor("recorder:state", (m) => m.recording?.status === "recording");
    O.send({ type: "recorder:stop", clientMsgId: cid(), spaceItemId: env.recorderId });
    await A.waitFor("recorder:state", (m) => m.recording === null && m.reason === "stopped");
    await until(async () => (await rowOf(recordingId))?.status === "processing");

    clock.advance(RECORDING_EGRESS_CHECK_AFTER_MS - 1_000);
    expect(await world.checkRecordingEgress()).toBe(0);
    expect(await rowOf(recordingId)).toMatchObject({ status: "processing" });

    clock.advance(2_000);
    const active = spyOn(recorder, "getEgressStatus").mockImplementation(async (egressId) => ({
      egressId,
      roomName: `zone-${env.meeting}`,
      kind: "active",
    }));
    try {
      expect(await world.checkRecordingEgress()).toBe(0);
      expect(active).toHaveBeenCalled();
    } finally {
      active.mockRestore();
    }
    expect(await rowOf(recordingId)).toMatchObject({ status: "processing" });

    expect(await world.checkRecordingEgress()).toBeGreaterThanOrEqual(1);
    expect(await rowOf(recordingId)).toMatchObject({
      status: "ready",
      endReason: "stopped",
      sizeBytes: 1,
      durationMs: 1_000,
    });
    expect(await world.checkRecordingEgress()).toBe(0);
  });

  test("the egress check leaves a recording processing when LiveKit has no answer", async () => {
    const env = await mkEnv();
    const { O, A, recordingId } = await startRecording(env);
    A.send({ type: "recorder:consent", clientMsgId: cid(), recordingId, accept: true });
    await O.waitFor("recorder:state", (m) => m.recording?.status === "recording");
    O.send({ type: "recorder:stop", clientMsgId: cid(), spaceItemId: env.recorderId });
    await until(async () => (await rowOf(recordingId))?.status === "processing");
    clock.advance(RECORDING_EGRESS_CHECK_AFTER_MS + 1_000);
    const unknown = spyOn(recorder, "getEgressStatus").mockRejectedValue(new Error("fixture-secret"));
    const warnings = spyOn(quiet, "warn");
    try {
      await world.checkRecordingEgress();
      expect(await rowOf(recordingId)).toMatchObject({ status: "processing" });
      expect(warnings).toHaveBeenCalledWith(expect.stringContaining(recordingId));
      expect(warnings.mock.calls.flat().map(String).join(" ")).not.toContain("fixture-secret");
    } finally {
      warnings.mockRestore();
      unknown.mockRestore();
    }
    await world.checkRecordingEgress();
    expect(await rowOf(recordingId)).toMatchObject({ status: "ready" });
  });

  test("a complete report with zero file metrics finishes as failed", async () => {
    const env = await mkEnv();
    const { O, A, recordingId } = await startRecording(env);
    A.send({ type: "recorder:consent", clientMsgId: cid(), recordingId, accept: true });
    await O.waitFor("recorder:state", (m) => m.recording?.status === "recording");
    const live = await rowOf(recordingId);
    O.send({ type: "recorder:stop", clientMsgId: cid(), spaceItemId: env.recorderId });
    await A.waitFor("recorder:state", (m) => m.recording === null && m.reason === "stopped");
    await until(async () => (await rowOf(recordingId))?.status === "processing");

    await eventBus.publish({
      busEventId: Bun.randomUUIDv7(),
      type: "recording.egress_ended",
      v: 1,
      t: clock.now().getTime(),
      spaceId: env.spaceId,
      data: {
        recordingId,
        egressId: live?.egressId ?? "",
        outcome: "complete",
        sizeBytes: 0,
        durationMs: 0,
      },
    });
    await until(async () => (await rowOf(recordingId))?.status === "failed");
    expect(await rowOf(recordingId)).toMatchObject({ status: "failed", endReason: "stopped" });
  });

  test("the zone emptying stops the recording with reason emptied", async () => {
    const env = await mkEnv();
    const { O, A, recordingId } = await startRecording(env);
    A.send({ type: "recorder:consent", clientMsgId: cid(), recordingId, accept: true });
    await O.waitFor("recorder:state", (m) => m.recording?.status === "recording");
    O.send({ type: "space:leave" });
    A.send({ type: "space:leave" });
    await tick(2);
    await until(async () => (await rowOf(recordingId))?.status === "processing");
    expect(await rowOf(recordingId)).toMatchObject({ endReason: "emptied" });
    await world.flush();
    await eventually(() =>
      expect(publishedOf("recording.stopped", recordingId)[0]?.data).toMatchObject({
        reason: "emptied",
        byUserId: null,
      }),
    );
  });

  test("two hours after the start the recording stops with reason time_limit", async () => {
    const env = await mkEnv();
    const { O, A, recordingId } = await startRecording(env);
    A.send({ type: "recorder:consent", clientMsgId: cid(), recordingId, accept: true });
    await O.waitFor("recorder:state", (m) => m.recording?.status === "recording");
    clock.advance(RECORDING_MAX_MS);
    await tick(2);
    await until(async () => (await rowOf(recordingId))?.status === "processing");
    expect(await rowOf(recordingId)).toMatchObject({ endReason: "time_limit" });
  });

  test("LiveKit ending the recording early keeps the file as ready with limit_reached", async () => {
    const env = await mkEnv();
    const { O, A, recordingId } = await startRecording(env);
    A.send({ type: "recorder:consent", clientMsgId: cid(), recordingId, accept: true });
    await O.waitFor("recorder:state", (m) => m.recording?.status === "recording");
    const live = await rowOf(recordingId);

    await eventBus.publish({
      busEventId: Bun.randomUUIDv7(),
      type: "recording.egress_ended",
      v: 1,
      t: clock.now().getTime(),
      spaceId: env.spaceId,
      data: {
        recordingId,
        egressId: live?.egressId ?? "",
        outcome: "limit_reached",
        sizeBytes: 2_000_000,
        durationMs: 45_000,
      },
    });
    const state = await A.waitFor(
      "recorder:state",
      (m) => m.recording === null && m.reason === "limit_reached",
    );
    expect(state.spaceItemId).toBe(env.recorderId);
    expect(await rowOf(recordingId)).toMatchObject({
      status: "ready",
      endReason: "limit_reached",
      sizeBytes: 2_000_000,
      durationMs: 45_000,
    });
    await world.flush();
    await eventually(() =>
      expect(publishedOf("recording.stopped", recordingId)[0]?.data).toMatchObject({
        reason: "limit_reached",
        byUserId: null,
      }),
    );
  });
});

async function until(check: () => Promise<boolean>, timeoutMs = 3000) {
  const end = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > end) throw new Error("timeout waiting for the database");
    await Bun.sleep(5);
  }
}

async function eventually(check: () => void, timeoutMs = 3000) {
  const end = Date.now() + timeoutMs;
  for (;;) {
    try {
      check();
      return;
    } catch (error) {
      if (Date.now() > end) throw error;
      await Bun.sleep(5);
    }
  }
}

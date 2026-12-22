import { describe, expect, test } from "bun:test";
import { RECORDING_CONSENT_MS, RECORDING_MAX_MS } from "@xom/protocol/realtime";
import {
  type Outgoing,
  type RecorderItem,
  type SimResult,
  SpaceSim,
  TEST_MAP_DATA,
  TEST_ZONE_MEETING,
  TICK_MS,
  TILE_PX,
} from "#src/sim/index.ts";

const look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};

const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [OWNER, ADMIN, MEMBER, OTHER, GUEST, NEWCOMER, NPC] = [
  uid(1),
  uid(2),
  uid(3),
  uid(4),
  uid(5),
  uid(6),
  uid(7),
];
const SPACE = uid(900);
const ITEM = uid(500);
const T0 = 1_700_000_000_000;
const EGRESS = "EG_test";

type Role = "owner" | "admin" | "member" | "guest";
type M = Outgoing["message"];

function ofType<T extends M["type"]>(out: readonly Outgoing[], type: T) {
  return out.filter((o) => o.message.type === type) as {
    to: Outgoing["to"];
    message: Extract<M, { type: T }>;
  }[];
}

const recipients = (o: Outgoing) => (o.to.kind === "users" ? [...o.to.userIds].sort() : []);

class Harness {
  readonly sim: SpaceSim;
  now = T0;
  private idN = 0;

  constructor() {
    this.sim = new SpaceSim({
      spaceId: SPACE,
      map: TEST_MAP_DATA,
      newId: () => `0198c000-0000-7000-8000-${String(++this.idN).padStart(12, "0")}`,
      random: () => 0.5,
    });
  }

  joinIn(userId: string, role: Role = "member", isVisitor = false) {
    const zone = TEST_MAP_DATA.zones.find((z) => z.zoneId === TEST_ZONE_MEETING);
    if (!zone) throw new Error("meeting zone missing");
    const offset = this.sim.occupantsOf(TEST_ZONE_MEETING).length;
    return this.sim.join(
      {
        userId,
        handle: `u_${userId.slice(-4)}`,
        displayName: userId.slice(-4),
        look,
        role,
        isVisitor,
        savedPosition: { x: (zone.rect.tx + 2 + offset + 0.5) * TILE_PX, y: (zone.rect.ty + 2.5) * TILE_PX },
      },
      this.now,
    );
  }

  joinOutside(userId: string, role: Role = "member") {
    return this.sim.join(
      {
        userId,
        handle: `u_${userId.slice(-4)}`,
        displayName: userId.slice(-4),
        look,
        role,
        savedPosition: { x: 10.5 * TILE_PX, y: 4.5 * TILE_PX },
      },
      this.now,
    );
  }

  request(
    userId: string,
    item: RecorderItem | null = { zoneId: TEST_ZONE_MEETING, isLiveMeetupHost: false },
  ) {
    return this.sim.requestRecording(
      userId,
      { clientMsgId: `req-${userId.slice(-4)}`, spaceItemId: ITEM },
      item,
      this.now,
    );
  }

  consent(userId: string, recordingId: string, accept: boolean) {
    return this.sim.handle(
      userId,
      { type: "recorder:consent", clientMsgId: `con-${userId.slice(-4)}`, recordingId, accept },
      this.now,
    );
  }

  stop(userId: string) {
    return this.sim.handle(
      userId,
      { type: "recorder:stop", clientMsgId: `stp-${userId.slice(-4)}`, spaceItemId: ITEM },
      this.now,
    );
  }

  tick(): SimResult {
    this.now += TICK_MS;
    return this.sim.tick(this.now);
  }

  tickAt(now: number): SimResult {
    this.now = now;
    return this.sim.tick(now);
  }

  walk(userId: string, dx: number, ticks: number, dy = 0): SimResult {
    const all: SimResult = { out: [], facts: [] };
    for (let i = 0; i < ticks; i++) {
      this.sim.move(userId, { tick: this.sim.currentTick + 1, dx, dy }, this.now);
      const r = this.tick();
      all.out.push(...r.out);
      all.facts.push(...r.facts);
    }
    return all;
  }

  startedRecording(starter: string = OWNER, others: string[] = []): string {
    this.joinIn(starter, "owner");
    for (const o of others) this.joinIn(o);
    const r = this.request(starter);
    const recordingId = ackRef(r);
    for (const o of others) this.consent(o, recordingId, true);
    this.sim.recordingStarted(recordingId, { egressId: EGRESS, startedAt: this.now }, this.now);
    return recordingId;
  }
}

function ackRef(r: SimResult): string {
  const acked = ofType(r.out, "message:acked")[0]?.message;
  if (!acked?.refId) throw new Error("no refId");
  return acked.refId;
}

const codeOf = (r: SimResult) => ofType(r.out, "message:rejected")[0]?.message;

describe("recorder:request (spec/04 §11a Ask)", () => {
  test("Owner and Admin may ask, a member only while hosting an event running in the zone", () => {
    for (const [role, host, allowed] of [
      ["owner", false, true],
      ["admin", false, true],
      ["member", false, false],
      ["member", true, true],
      ["guest", true, false],
    ] as const) {
      const h = new Harness();
      h.joinIn(OWNER, role);
      const r = h.request(OWNER, { zoneId: TEST_ZONE_MEETING, isLiveMeetupHost: host });
      if (allowed) expect(ofType(r.out, "message:acked")).toHaveLength(1);
      else expect(codeOf(r)).toMatchObject({ refType: "recorder:request", code: "forbidden" });
    }
  });

  test("a visitor cannot ask", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner", true);
    expect(codeOf(h.request(OWNER))).toMatchObject({ code: "forbidden" });
  });

  test("the avatar must stand in the recorder's zone", () => {
    const h = new Harness();
    h.joinOutside(OWNER, "owner");
    expect(codeOf(h.request(OWNER))).toMatchObject({ code: "not_in_zone" });
    h.joinIn(ADMIN, "admin");
    expect(codeOf(h.request(ADMIN, null))).toMatchObject({ code: "not_found" });
    expect(codeOf(h.request(ADMIN, { zoneId: uid(777), isLiveMeetupHost: false }))).toMatchObject({
      code: "not_found",
    });
    expect(codeOf(h.request(ADMIN, { zoneId: null, isLiveMeetupHost: false }))).toMatchObject({
      code: "not_found",
    });
  });

  test("asking sends consent_requested to everyone in the zone and pending state to the space", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    h.joinOutside(OTHER);
    const r = h.request(OWNER);
    const recordingId = ackRef(r);

    const asked = ofType(r.out, "recorder:consent_requested");
    expect(asked).toHaveLength(1);
    expect(recipients(asked[0] as Outgoing)).toEqual([MEMBER, OWNER].sort());
    expect(asked[0]?.message).toEqual({
      type: "recorder:consent_requested",
      recordingId,
      zoneId: TEST_ZONE_MEETING,
      spaceItemId: ITEM,
      byUserId: OWNER,
      expiresAt: T0 + 60_000,
      t: T0,
    });

    const state = ofType(r.out, "recorder:state");
    expect(state).toHaveLength(1);
    expect(state[0]?.to).toEqual({ kind: "space" });
    expect(state[0]?.message).toEqual({
      type: "recorder:state",
      zoneId: TEST_ZONE_MEETING,
      spaceItemId: ITEM,
      recording: { recordingId, status: "pending", byUserId: OWNER, startedAt: null },
      reason: null,
      t: T0,
    });

    expect(r.facts).toEqual([
      {
        kind: "recording_requested",
        recordingId,
        zoneId: TEST_ZONE_MEETING,
        spaceItemId: ITEM,
        byUserId: OWNER,
        objectKey: `spaces/${SPACE}/recordings/${recordingId}.mp4`,
        t: T0,
      },
    ]);
    expect(RECORDING_CONSENT_MS).toBe(60_000);
  });

  test("at most one live recording per recorder", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    h.request(OWNER);
    expect(codeOf(h.request(OWNER))).toMatchObject({ code: "conflict", detail: "recording_active" });
  });

  test("the requester counts as agreeing: alone in the zone the egress starts at once", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    const r = h.request(OWNER);
    expect(r.facts.map((f) => f.kind)).toEqual(["recording_requested", "recording_start_requested"]);
  });
});

describe("recorder:consent (spec/04 §11a Agree)", () => {
  test("starts when everyone has agreed, and the REC light turns on after the egress started", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    h.joinIn(OTHER);
    const recordingId = ackRef(h.request(OWNER));

    const first = h.consent(MEMBER, recordingId, true);
    expect(ofType(first.out, "message:acked")).toHaveLength(1);
    expect(first.facts).toEqual([]);

    h.now += 5000;
    const second = h.consent(OTHER, recordingId, true);
    expect(second.facts).toEqual([
      {
        kind: "recording_start_requested",
        recordingId,
        zoneId: TEST_ZONE_MEETING,
        spaceItemId: ITEM,
        byUserId: OWNER,
        objectKey: `spaces/${SPACE}/recordings/${recordingId}.mp4`,
        t: T0 + 5000,
      },
    ]);
    expect(ofType(second.out, "recorder:state")).toHaveLength(0);

    const started = h.sim.recordingStarted(
      recordingId,
      { egressId: EGRESS, startedAt: T0 + 6000 },
      T0 + 6000,
    );
    expect(ofType(started.out, "recorder:state")[0]?.message).toEqual({
      type: "recorder:state",
      zoneId: TEST_ZONE_MEETING,
      spaceItemId: ITEM,
      recording: { recordingId, status: "recording", byUserId: OWNER, startedAt: T0 + 6000 },
      reason: null,
      t: T0 + 6000,
    });
  });

  test("a refusal moves that person just outside and does not cancel the request", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    h.joinIn(OTHER);
    const recordingId = ackRef(h.request(OWNER));
    h.consent(MEMBER, recordingId, true);
    const r = h.consent(OTHER, recordingId, false);
    expect(ofType(r.out, "message:acked")).toHaveLength(1);
    expect(r.facts).toEqual([
      { kind: "zone_left", userId: OTHER, zoneId: TEST_ZONE_MEETING, t: T0 },
      {
        kind: "recording_start_requested",
        recordingId,
        zoneId: TEST_ZONE_MEETING,
        spaceItemId: ITEM,
        byUserId: OWNER,
        objectKey: `spaces/${SPACE}/recordings/${recordingId}.mp4`,
        t: T0,
      },
    ]);
    expect(ofType(r.out, "zone:left")[0]?.message).toMatchObject({
      zoneId: TEST_ZONE_MEETING,
      userId: OTHER,
    });
    const blocked = ofType(r.out, "zone:blocked");
    expect(blocked).toHaveLength(1);
    expect(recipients(blocked[0] as Outgoing)).toEqual([OTHER]);
    expect(blocked[0]?.message).toMatchObject({
      zoneId: TEST_ZONE_MEETING,
      reason: "recording",
      canKnock: false,
    });
    expect(ofType(r.out, "recorder:state")).toHaveLength(0);

    const av = h.sim.avatarOf(OTHER);
    expect(av?.zoneId).toBeNull();
    const tx = Math.floor((av?.x ?? 0) / TILE_PX);
    const ty = Math.floor((av?.y ?? 0) / TILE_PX);
    const inMeeting = tx >= 14 && tx < 22 && ty >= 2 && ty < 8;
    expect(inMeeting).toBe(false);
    expect(Math.abs(tx - 18) + Math.abs(ty - 4)).toBeLessThanOrEqual(3);
    expect(h.sim.occupantsOf(TEST_ZONE_MEETING).sort()).toEqual([MEMBER, OWNER].sort());
  });

  test("someone who refused cannot walk back in while pending until they accept the offer", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    h.joinOutside(OTHER);
    const recordingId = ackRef(h.request(OWNER));
    h.walk(OTHER, 1, 20);
    expect(h.sim.avatarOf(OTHER)?.zoneId).toBe(TEST_ZONE_MEETING);
    h.consent(OTHER, recordingId, false);
    expect(h.sim.avatarOf(OTHER)?.zoneId).toBeNull();

    h.now += 2000;
    const tryAgain = h.walk(OTHER, 0, 20, 1);
    expect(h.sim.avatarOf(OTHER)?.zoneId).toBeNull();
    const blocked = ofType(tryAgain.out, "zone:blocked");
    expect(blocked.length).toBeGreaterThan(0);
    expect(blocked[0]?.message).toMatchObject({ reason: "recording", canKnock: false });
    const offered = ofType(tryAgain.out, "recorder:consent_requested");
    expect(offered.length).toBeGreaterThan(0);
    expect(offered[0]?.message).toMatchObject({ recordingId, expiresAt: T0 + 60_000 });

    expect(ofType(h.consent(OTHER, recordingId, true).out, "message:acked")).toHaveLength(1);
    const entered = h.walk(OTHER, 0, 10, 1);
    expect(ofType(entered.out, "recorder:consent_requested")).toHaveLength(0);
    expect(h.sim.avatarOf(OTHER)?.zoneId).toBe(TEST_ZONE_MEETING);
  });

  test("no answer by the 60 second deadline counts as consent, exactly at the deadline", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    const recordingId = ackRef(h.request(OWNER));

    const before = h.tickAt(T0 + 59_999);
    expect(before.facts).toEqual([]);
    const at = h.tickAt(T0 + 60_000);
    expect(at.facts).toEqual([
      {
        kind: "recording_start_requested",
        recordingId,
        zoneId: TEST_ZONE_MEETING,
        spaceItemId: ITEM,
        byUserId: OWNER,
        objectKey: `spaces/${SPACE}/recordings/${recordingId}.mp4`,
        t: T0 + 60_000,
      },
    ]);
  });

  test("an answer after the deadline is too late to refuse", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    const recordingId = ackRef(h.request(OWNER));
    h.tickAt(T0 + 60_000);
    expect(codeOf(h.consent(MEMBER, recordingId, false))).toMatchObject({
      code: "conflict",
      detail: "not_pending",
    });
  });

  test("a refusal at the deadline cannot eject someone before the next tick", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    const recordingId = ackRef(h.request(OWNER));
    h.now = T0 + 60_000;
    const result = h.consent(MEMBER, recordingId, false);
    expect(codeOf(result)).toMatchObject({ code: "conflict", detail: "not_pending" });
    expect(result.facts.map((fact) => fact.kind)).toEqual(["recording_start_requested"]);
    expect(h.sim.occupantsOf(TEST_ZONE_MEETING)).toContain(MEMBER);
  });

  test("the requester leaving before REC cancels with reason requester_left", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    const recordingId = ackRef(h.request(OWNER));
    h.sim.leave(OWNER, h.now);
    const r = h.tickAt(T0 + 1000);
    expect(r.facts).toEqual([
      {
        kind: "recording_cancelled",
        recordingId,
        zoneId: TEST_ZONE_MEETING,
        spaceItemId: ITEM,
        reason: "requester_left",
        t: T0 + 1000,
      },
    ]);
    expect(ofType(r.out, "recorder:state")[0]?.message).toMatchObject({
      recording: null,
      reason: "requester_left",
    });
    expect(ofType(h.request(MEMBER).out, "message:rejected")).toHaveLength(1);
  });

  test("the requester refusing their own request cancels it with requester_left", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    const recordingId = ackRef(h.request(OWNER));
    const r = h.consent(OWNER, recordingId, false);
    expect(r.facts.map((f) => f.kind)).toEqual(["zone_left", "recording_cancelled"]);
    expect(r.facts[1]).toMatchObject({ reason: "requester_left" });
  });

  test("an NPC in the zone is never asked and never blocks", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    const zone = TEST_MAP_DATA.zones.find((z) => z.zoneId === TEST_ZONE_MEETING);
    if (!zone) throw new Error("meeting zone missing");
    h.sim.join(
      {
        userId: NPC,
        handle: "npc_guide",
        displayName: "Guide",
        look,
        role: "member",
        npc: true,
        savedPosition: { x: (zone.rect.tx + 5.5) * TILE_PX, y: (zone.rect.ty + 4.5) * TILE_PX },
      },
      h.now,
    );
    expect(h.sim.avatarOf(NPC)?.zoneId).toBe(TEST_ZONE_MEETING);
    const humans = new Map(h.sim.snapshot(OWNER, h.now).avatars.map((a) => [a.userId, a.human]));
    expect(humans.get(OWNER)).toBe(true);
    expect(humans.get(NPC)).toBe(false);
    const r = h.request(OWNER);
    const asked = ofType(r.out, "recorder:consent_requested");
    expect(asked.flatMap((o) => recipients(o as Outgoing))).toEqual([OWNER]);
    expect(r.facts.map((f) => f.kind)).toEqual(["recording_requested", "recording_start_requested"]);
  });

  test("an emptied zone cancels with reason emptied", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    const recordingId = ackRef(h.request(OWNER));
    h.sim.leave(OWNER, h.now);
    h.sim.leave(MEMBER, h.now);
    const r = h.tickAt(T0 + 1000);
    expect(r.facts).toEqual([
      {
        kind: "recording_cancelled",
        recordingId,
        zoneId: TEST_ZONE_MEETING,
        spaceItemId: ITEM,
        reason: "emptied",
        t: T0 + 1000,
      },
    ]);
  });

  test("a person who leaves the zone no longer needs to answer", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    h.joinIn(OTHER);
    const recordingId = ackRef(h.request(OWNER));
    h.consent(MEMBER, recordingId, true);
    expect(h.tickAt(T0 + 1000).facts).toEqual([]);
    h.sim.leave(OTHER, h.now);
    const r = h.tickAt(T0 + 2000);
    expect(r.facts.map((f) => f.kind)).toEqual(["recording_start_requested"]);
  });

  test("someone who enters while consent is pending gets the request and is waited for", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    const pendingId = ackRef(h.request(OWNER));
    h.joinOutside(OTHER);
    const walked = h.walk(OTHER, 1, 20);
    const asked = ofType(walked.out, "recorder:consent_requested");
    expect(asked).toHaveLength(1);
    expect(recipients(asked[0] as Outgoing)).toEqual([OTHER]);
    expect(asked[0]?.message).toMatchObject({ recordingId: pendingId, expiresAt: T0 + 60_000 });
    expect(h.sim.avatarOf(OTHER)?.zoneId).toBe(TEST_ZONE_MEETING);
    expect(h.consent(MEMBER, pendingId, true).facts).toEqual([]);
    expect(h.consent(OTHER, pendingId, true).facts.map((f) => f.kind)).toEqual(["recording_start_requested"]);
  });

  test("a resumed occupant gets the pending request after the snapshot with its original deadline", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    const request = h.request(OWNER);
    const recordingId = ackRef(request);
    const initial = ofType(request.out, "recorder:consent_requested").find((out) =>
      recipients(out as Outgoing).includes(MEMBER),
    )?.message;
    if (!initial) throw new Error("the member did not receive the original consent request");

    const resumed = h.joinIn(MEMBER);
    const snapshotIndex = resumed.out.findIndex((out) => out.message.type === "space:snapshot");
    const consentIndex = resumed.out.findIndex(
      (out) => out.message.type === "recorder:consent_requested" && out.message.recordingId === recordingId,
    );
    expect(snapshotIndex).toBeGreaterThanOrEqual(0);
    expect(consentIndex).toBeGreaterThan(snapshotIndex);
    const resumedMessage = resumed.out[consentIndex]?.message;
    if (resumedMessage?.type !== "recorder:consent_requested")
      throw new Error("missing resumed consent request");
    expect(resumedMessage.expiresAt).toBe(initial.expiresAt);
  });

  test("a person outside the zone cannot answer a pending request", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    h.joinOutside(OTHER);
    const recordingId = ackRef(h.request(OWNER));
    expect(codeOf(h.consent(OTHER, recordingId, false))).toMatchObject({ code: "not_in_zone" });
    expect(codeOf(h.consent(MEMBER, uid(999), true))).toMatchObject({ code: "not_found" });
  });
});

describe("a newcomer during a recording (spec/04 §11a Newcomer)", () => {
  test("is blocked with reason recording and no knock, and receives consent_requested", () => {
    const h = new Harness();
    h.startedRecording(OWNER, [MEMBER]);
    h.joinOutside(NEWCOMER);
    const r = h.walk(NEWCOMER, 1, 20);
    const blocked = ofType(r.out, "zone:blocked");
    expect(blocked.length).toBeGreaterThan(0);
    expect(blocked[0]?.message).toMatchObject({
      zoneId: TEST_ZONE_MEETING,
      reason: "recording",
      canKnock: false,
    });
    const asked = ofType(r.out, "recorder:consent_requested");
    expect(asked.length).toBeGreaterThan(0);
    expect(recipients(asked[0] as Outgoing)).toEqual([NEWCOMER]);
    expect(h.sim.avatarOf(NEWCOMER)?.zoneId).toBeNull();
  });

  test("a resumed blocked person gets the same unexpired offer after the snapshot", () => {
    const h = new Harness();
    const recordingId = h.startedRecording(OWNER, [MEMBER]);
    h.joinOutside(NEWCOMER);
    const blocked = h.walk(NEWCOMER, 1, 20);
    const original = ofType(blocked.out, "recorder:consent_requested")
      .filter((out) => out.message.recordingId === recordingId)
      .at(-1)?.message;
    if (!original) throw new Error("the blocked person did not receive a consent offer");

    const resumed = h.joinOutside(NEWCOMER);
    const snapshotIndex = resumed.out.findIndex((out) => out.message.type === "space:snapshot");
    const offerIndex = resumed.out.findIndex(
      (out) => out.message.type === "recorder:consent_requested" && out.message.recordingId === recordingId,
    );
    expect(snapshotIndex).toBeGreaterThanOrEqual(0);
    expect(offerIndex).toBeGreaterThan(snapshotIndex);
    const resumedMessage = resumed.out[offerIndex]?.message;
    if (resumedMessage?.type !== "recorder:consent_requested")
      throw new Error("missing resumed consent offer");
    expect(resumedMessage.expiresAt).toBe(original.expiresAt);
  });

  test("accept: true lets the newcomer in", () => {
    const h = new Harness();
    const recordingId = h.startedRecording(OWNER, [MEMBER]);
    h.joinOutside(NEWCOMER);
    h.walk(NEWCOMER, 1, 20);
    const r = h.consent(NEWCOMER, recordingId, true);
    expect(ofType(r.out, "message:acked")).toHaveLength(1);
    h.walk(NEWCOMER, 1, 20);
    expect(h.sim.avatarOf(NEWCOMER)?.zoneId).toBe(TEST_ZONE_MEETING);
  });

  test("accept: false keeps the newcomer out", () => {
    const h = new Harness();
    const recordingId = h.startedRecording(OWNER, [MEMBER]);
    h.joinOutside(NEWCOMER);
    h.walk(NEWCOMER, 1, 20);
    expect(ofType(h.consent(NEWCOMER, recordingId, false).out, "message:acked")).toHaveLength(1);
    h.walk(NEWCOMER, 1, 20);
    expect(h.sim.avatarOf(NEWCOMER)?.zoneId).toBeNull();
    expect(h.sim.occupantsOf(TEST_ZONE_MEETING).sort()).toEqual([MEMBER, OWNER].sort());
  });

  test("a newcomer who was never asked cannot accept", () => {
    const h = new Harness();
    const recordingId = h.startedRecording(OWNER, [MEMBER]);
    h.joinOutside(NEWCOMER);
    expect(codeOf(h.consent(NEWCOMER, recordingId, true))).toMatchObject({ code: "forbidden" });
  });

  test("the offer lasts 60 seconds", () => {
    const h = new Harness();
    const recordingId = h.startedRecording(OWNER, [MEMBER]);
    h.joinOutside(NEWCOMER);
    h.walk(NEWCOMER, 1, 20);
    h.now += 60_000;
    expect(codeOf(h.consent(NEWCOMER, recordingId, true))).toMatchObject({
      code: "conflict",
      detail: "expired",
    });
  });

  test("someone who refused before REC must accept a new 60 second offer to come back", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    h.joinIn(OTHER);
    const recordingId = ackRef(h.request(OWNER));
    h.consent(OTHER, recordingId, false);
    h.consent(MEMBER, recordingId, true);
    h.sim.recordingStarted(recordingId, { egressId: EGRESS, startedAt: h.now }, h.now);
    h.now += 5000;
    const r = h.walk(OTHER, 0, 10, 1);
    expect(h.sim.avatarOf(OTHER)?.zoneId).toBeNull();
    const offered = ofType(r.out, "recorder:consent_requested");
    expect(offered.length).toBeGreaterThan(0);
    expect(offered[0]?.message.expiresAt).toBeGreaterThan(T0 + 60_000);
    h.consent(OTHER, recordingId, true);
    h.walk(OTHER, 0, 10, 1);
    expect(h.sim.avatarOf(OTHER)?.zoneId).toBe(TEST_ZONE_MEETING);
  });

  test("an occupant cannot withdraw consent after the recording started", () => {
    const h = new Harness();
    const recordingId = h.startedRecording(OWNER, [MEMBER]);
    expect(codeOf(h.consent(MEMBER, recordingId, false))).toMatchObject({ code: "conflict" });
    expect(ofType(h.consent(MEMBER, recordingId, true).out, "message:acked")).toHaveLength(1);
  });
});

describe("recorder:stop (spec/04 §11a Stop)", () => {
  test("the starter and Owner or Admin may stop, other members may not", () => {
    for (const [stopper, role, allowed] of [
      [OWNER, "owner", true],
      [ADMIN, "admin", true],
      [MEMBER, "member", false],
      [GUEST, "guest", false],
    ] as const) {
      const h = new Harness();
      h.startedRecording(OWNER, []);
      if (stopper !== OWNER) h.joinIn(stopper, role);
      const r = h.stop(stopper);
      if (allowed) expect(ofType(r.out, "message:acked")).toHaveLength(1);
      else expect(codeOf(r)).toMatchObject({ refType: "recorder:stop", code: "forbidden" });
    }
  });

  test("a member who started it (hosting an event) may stop it", () => {
    const h = new Harness();
    h.joinIn(MEMBER);
    const recordingId = ackRef(h.request(MEMBER, { zoneId: TEST_ZONE_MEETING, isLiveMeetupHost: true }));
    h.sim.recordingStarted(recordingId, { egressId: EGRESS, startedAt: h.now }, h.now);
    expect(ofType(h.stop(MEMBER).out, "message:acked")).toHaveLength(1);
  });

  test("asks World to stop the egress and ends the recording only when World reports it", () => {
    const h = new Harness();
    const recordingId = h.startedRecording(OWNER, []);
    h.joinIn(ADMIN, "admin");
    h.now += 1000;
    const r = h.stop(ADMIN);
    expect(r.facts).toEqual([
      {
        kind: "recording_stop_requested",
        recordingId,
        zoneId: TEST_ZONE_MEETING,
        spaceItemId: ITEM,
        egressId: EGRESS,
        reason: "stopped",
        byUserId: ADMIN,
        t: T0 + 1000,
      },
    ]);
    expect(ofType(r.out, "recorder:state")).toHaveLength(0);
    expect(codeOf(h.stop(OWNER))).toMatchObject({ code: "conflict", detail: "stopping" });

    const done = h.sim.finishRecording(recordingId, "stopped", h.now);
    expect(ofType(done.out, "recorder:state")[0]?.message).toMatchObject({
      zoneId: TEST_ZONE_MEETING,
      spaceItemId: ITEM,
      recording: null,
      reason: "stopped",
    });
    expect(codeOf(h.stop(OWNER))).toMatchObject({ code: "not_found" });
    expect(ofType(h.request(OWNER).out, "message:acked")).toHaveLength(1);
  });

  test("cannot stop before the recording runs", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    h.request(OWNER);
    expect(codeOf(h.stop(OWNER))).toMatchObject({ code: "conflict", detail: "not_started" });
  });

  test("stops by itself with reason emptied when the zone empties", () => {
    const h = new Harness();
    const recordingId = h.startedRecording(OWNER, [MEMBER]);
    h.sim.leave(OWNER, h.now);
    expect(h.tickAt(T0 + 1000).facts).toEqual([]);
    h.sim.leave(MEMBER, h.now);
    const r = h.tickAt(T0 + 2000);
    expect(r.facts).toEqual([
      {
        kind: "recording_stop_requested",
        recordingId,
        zoneId: TEST_ZONE_MEETING,
        spaceItemId: ITEM,
        egressId: EGRESS,
        reason: "emptied",
        byUserId: null,
        t: T0 + 2000,
      },
    ]);
    expect(h.tickAt(T0 + 3000).facts).toEqual([]);
  });

  test("stops by itself with reason time_limit after exactly 2 hours", () => {
    const h = new Harness();
    const recordingId = h.startedRecording(OWNER, [MEMBER]);
    expect(RECORDING_MAX_MS).toBe(2 * 60 * 60 * 1000);
    expect(h.tickAt(T0 + 2 * 3_600_000 - 1).facts).toEqual([]);
    const r = h.tickAt(T0 + 2 * 3_600_000);
    expect(r.facts).toEqual([
      {
        kind: "recording_stop_requested",
        recordingId,
        zoneId: TEST_ZONE_MEETING,
        spaceItemId: ITEM,
        egressId: EGRESS,
        reason: "time_limit",
        byUserId: null,
        t: T0 + 2 * 3_600_000,
      },
    ]);
  });
});

describe("provider and failure endings", () => {
  test("a failed egress start clears the light with reason failed", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    const r = h.request(OWNER);
    const recordingId = ackRef(r);
    const failed = h.sim.finishRecording(recordingId, "failed", h.now);
    expect(ofType(failed.out, "recorder:state")[0]?.message).toMatchObject({
      recording: null,
      reason: "failed",
    });
    expect(ofType(h.request(OWNER).out, "message:acked")).toHaveLength(1);
  });

  test("LiveKit ending the recording early reports limit_reached to the whole space", () => {
    const h = new Harness();
    const recordingId = h.startedRecording(OWNER, [MEMBER]);
    expect(h.sim.hasRecording(recordingId)).toBe(true);
    const r = h.sim.finishRecording(recordingId, "limit_reached", h.now);
    expect(ofType(r.out, "recorder:state")[0]).toMatchObject({
      to: { kind: "space" },
      message: { recording: null, reason: "limit_reached" },
    });
    expect(h.sim.hasRecording(recordingId)).toBe(false);
    expect(h.sim.finishRecording(recordingId, "limit_reached", h.now).out).toEqual([]);
  });

  test("a newcomer is not gated once the recording ended", () => {
    const h = new Harness();
    const recordingId = h.startedRecording(OWNER, [MEMBER]);
    h.sim.finishRecording(recordingId, "limit_reached", h.now);
    h.joinOutside(NEWCOMER);
    h.walk(NEWCOMER, 1, 20);
    expect(h.sim.avatarOf(NEWCOMER)?.zoneId).toBe(TEST_ZONE_MEETING);
  });
});

describe("space:snapshot recorders", () => {
  test("lists recorders that are pending or recording, omitted when none", () => {
    const h = new Harness();
    h.joinIn(OWNER, "owner");
    h.joinIn(MEMBER);
    expect(h.sim.snapshot(OWNER, h.now).recorders).toBeUndefined();

    const recordingId = ackRef(h.request(OWNER));
    h.joinOutside(NEWCOMER);
    expect(h.sim.snapshot(NEWCOMER, h.now).recorders).toEqual([
      {
        zoneId: TEST_ZONE_MEETING,
        spaceItemId: ITEM,
        recording: { recordingId, status: "pending", byUserId: OWNER, startedAt: null },
      },
    ]);

    h.consent(MEMBER, recordingId, true);
    h.sim.recordingStarted(recordingId, { egressId: EGRESS, startedAt: T0 + 100 }, T0 + 100);
    expect(h.sim.snapshot(NEWCOMER, h.now).recorders).toEqual([
      {
        zoneId: TEST_ZONE_MEETING,
        spaceItemId: ITEM,
        recording: { recordingId, status: "recording", byUserId: OWNER, startedAt: T0 + 100 },
      },
    ]);

    h.sim.finishRecording(recordingId, "stopped", T0 + 200);
    expect(h.sim.snapshot(NEWCOMER, h.now).recorders).toBeUndefined();
  });
});

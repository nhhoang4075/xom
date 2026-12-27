import { describe, expect, test } from "bun:test";
import {
  FOCUS_CHECK_INTERVAL_MS,
  FOCUS_CHECK_TIMEOUT_MS,
  FOCUS_DISCONNECT_GRACE_MS,
  FOCUS_MAX_MS,
  RHYTHM_SPECS,
  ZONE_RHYTHM_MAX_MS,
} from "#src/rules/focus.ts";
import { SpaceSim, TEST_MAP_DATA, TEST_ZONE_MEETING, TICK_MS, TILE_PX } from "#src/sim/index.ts";

const look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};

const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [AN, MINH, LAN, VISITOR] = [uid(1), uid(2), uid(3), uid(4)];
const T0 = 1_700_000_000_000;

function makeSim() {
  let idN = 0;
  let seed = 7;
  return new SpaceSim({
    spaceId: uid(900),
    map: TEST_MAP_DATA,
    newId: () => `0198c000-0000-7000-8000-${String(++idN).padStart(12, "0")}`,
    random: () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
      return seed / 2_147_483_648;
    },
  });
}

function joinInLobby(
  sim: SpaceSim,
  userId: string,
  role: "owner" | "admin" | "member" | "guest" = "member",
  isVisitor = false,
  showFocusing = true,
) {
  return sim.join(
    {
      userId,
      handle: `u_${userId.slice(-4)}`,
      displayName: userId.slice(-4),
      look,
      role,
      isVisitor,
      showFocusing,
    },
    T0,
  );
}

function joinInMeeting(
  sim: SpaceSim,
  userId: string,
  role: "owner" | "admin" | "member" | "guest" = "member",
  isVisitor = false,
) {
  const zone = TEST_MAP_DATA.zones.find((z) => z.zoneId === TEST_ZONE_MEETING);
  if (!zone) throw new Error("meeting zone missing");
  const offset = sim.occupantsOf(TEST_ZONE_MEETING).length;
  return sim.join(
    {
      userId,
      handle: `u_${userId.slice(-4)}`,
      displayName: userId.slice(-4),
      look,
      role,
      isVisitor,
      savedPosition: {
        x: (zone.rect.tx + 2 + offset + 0.5) * TILE_PX,
        y: (zone.rect.ty + 2.5) * TILE_PX,
      },
    },
    T0,
  );
}

describe("SpaceSim focus sessions (spec/04 §10)", () => {
  test("start, stop, replace an active session, and focus_not_active", () => {
    const sim = makeSim();
    joinInLobby(sim, AN);

    const noStop = sim.handle(AN, { type: "focus:stop", clientMsgId: "stop-000001" }, T0);
    expect(noStop.out[0]?.message).toMatchObject({
      type: "message:rejected",
      refType: "focus:stop",
      code: "focus_not_active",
      clientMsgId: "stop-000001",
    });

    const started = sim.handle(
      AN,
      { type: "focus:start", clientMsgId: "start-000001", rhythm: "25_5", label: "Code" },
      T0,
    );
    const ackMsg = started.out.find((o) => o.message.type === "message:acked")?.message;
    const focusMsg = started.out.find((o) => o.message.type === "focus:started")?.message;
    expect(ackMsg?.type).toBe("message:acked");
    expect(focusMsg?.type).toBe("focus:started");
    const sessionId = ackMsg?.type === "message:acked" ? ackMsg.refId : undefined;
    expect(sessionId).toBeDefined();
    expect(started.facts).toEqual([
      {
        kind: "focus_started",
        focusSessionId: sessionId ?? "",
        userId: AN,
        rhythm: "25_5",
        rhythmAnchorAt: T0,
        zoneId: null,
        startedAt: T0,
      },
    ]);
    expect(sim.avatarOf(AN)?.presence.activity).toBe("focusing");

    const replaced = sim.handle(
      AN,
      { type: "focus:start", clientMsgId: "start-000002", rhythm: "free" },
      T0 + 1000,
    );
    expect(replaced.out.find((o) => o.message.type === "focus:ended")?.message).toMatchObject({
      type: "focus:ended",
      focusSessionId: sessionId,
      reason: "replaced",
      focusedMinutes: 0,
    });
    const replacementAck = replaced.out.find((o) => o.message.type === "message:acked")?.message;
    const replacementId = replacementAck?.type === "message:acked" ? replacementAck.refId : undefined;

    const stopAt = T0 + 30 * 60_000;
    const stopped = sim.handle(AN, { type: "focus:stop", clientMsgId: "stop-000002" }, stopAt);
    const endedMsg = stopped.out.find((o) => o.message.type === "focus:ended")?.message;
    expect(endedMsg).toMatchObject({
      type: "focus:ended",
      focusSessionId: replacementId,
      reason: "stopped",
      startedAt: T0 + 1000,
      endedAt: stopAt,
      focusedMinutes: 29,
    });
    expect(stopped.facts).toEqual([
      {
        kind: "focus_ended",
        focusSessionId: replacementId ?? "",
        userId: AN,
        rhythm: "free",
        startedAt: T0 + 1000,
        endedAt: stopAt,
        focusedSeconds: 30 * 60 - 1,
        focusedMinutes: 29,
        reason: "stopped",
      },
    ]);
    expect(sim.avatarOf(AN)?.presence.activity).toBeNull();
  });

  test("visitors cannot start focus sessions", () => {
    const sim = makeSim();
    joinInLobby(sim, VISITOR, "guest", true);
    const res = sim.handle(VISITOR, { type: "focus:start", clientMsgId: "vis-000001", rhythm: "free" }, T0);
    expect(res.out[0]?.message).toMatchObject({
      type: "message:rejected",
      code: "forbidden",
      clientMsgId: "vis-000001",
    });
  });

  test("showFocusing=false suppresses presence activity while keeping the focus session", () => {
    const sim = makeSim();
    joinInLobby(sim, AN, "member", false, false);
    sim.handle(AN, { type: "focus:start", clientMsgId: "privacy-0001", rhythm: "free" }, T0);
    expect(sim.avatarOf(AN)?.presence.activity).toBeNull();
    expect(sim.snapshot(AN, T0).self.focusSession?.focusSessionId).toBeDefined();
  });

  test("toggling showFocusing during a session hides and restores the activity for others", () => {
    const sim = makeSim();
    joinInLobby(sim, AN);
    sim.handle(AN, { type: "focus:start", clientMsgId: "privacy-0002", rhythm: "free" }, T0);
    sim.tick(T0 + TICK_MS);
    const activityOf = (now: number) =>
      sim
        .tick(now)
        .out.flatMap((o) => (o.message.type === "presence:changed" ? [o.message.presence.activity] : []));

    sim.setShowFocusing(AN, false);
    expect(activityOf(T0 + 2 * TICK_MS)).toEqual([null]);
    expect(sim.snapshot(AN, T0).self.focusSession?.focusSessionId).toBeDefined();

    sim.setShowFocusing(AN, true);
    expect(activityOf(T0 + 3 * TICK_MS)).toEqual(["focusing"]);
  });

  test("turning showFocusing on without a session, or off over another activity, changes nothing", () => {
    const sim = makeSim();
    joinInLobby(sim, AN, "member", false, false);
    sim.setShowFocusing(AN, true);
    expect(sim.avatarOf(AN)?.presence.activity).toBeNull();

    sim.setActivity(AN, "sharing_screen");
    sim.setShowFocusing(AN, false);
    expect(sim.avatarOf(AN)?.presence.activity).toBe("sharing_screen");
  });

  test("60-minute check-in emits focus:check, confirm extends, missing ends with check_missed", () => {
    const sim = makeSim();
    joinInLobby(sim, AN);
    const started = sim.handle(AN, { type: "focus:start", clientMsgId: "chk-000001", rhythm: "free" }, T0);
    const sessionId = started.out.find((o) => o.message.type === "message:acked")?.message;
    const sid = sessionId?.type === "message:acked" ? (sessionId.refId ?? "") : "";

    const checkTick = sim.tick(T0 + FOCUS_CHECK_INTERVAL_MS);
    const checkMsg = checkTick.out.find((o) => o.message.type === "focus:check")?.message;
    expect(checkMsg?.type).toBe("focus:check");
    if (checkMsg?.type !== "focus:check") throw new Error("expected focus:check");
    expect(checkMsg.focusSessionId).toBe(sid);
    expect(checkMsg.deadline).toBe(T0 + FOCUS_CHECK_INTERVAL_MS + FOCUS_CHECK_TIMEOUT_MS);
    expect(checkTick.facts).toContainEqual({
      kind: "focus_check_requested",
      focusSessionId: sid,
      userId: AN,
      checkId: checkMsg.checkId,
      deadline: checkMsg.deadline,
      at: T0 + FOCUS_CHECK_INTERVAL_MS,
    });
    expect(sim.tick(T0 + FOCUS_CHECK_INTERVAL_MS + 500).facts).toEqual([]);

    const wrongCheck = sim.handle(
      AN,
      { type: "focus:confirm", focusSessionId: sid, checkId: uid(999) },
      T0 + FOCUS_CHECK_INTERVAL_MS + 1000,
    );
    expect(wrongCheck.out[0]?.message).toMatchObject({ type: "message:rejected", code: "conflict" });

    const confirmAt = T0 + FOCUS_CHECK_INTERVAL_MS + 60_000;
    const confirmed = sim.handle(
      AN,
      { type: "focus:confirm", focusSessionId: sid, checkId: checkMsg.checkId },
      confirmAt,
    );
    expect(confirmed.facts).toEqual([
      { kind: "focus_confirmed", focusSessionId: sid, userId: AN, lastConfirmedAt: confirmAt },
    ]);

    const secondCheck = sim.tick(confirmAt + FOCUS_CHECK_INTERVAL_MS);
    expect(secondCheck.out.some((o) => o.message.type === "focus:check")).toBe(true);

    const missed = sim.tick(confirmAt + FOCUS_CHECK_INTERVAL_MS + FOCUS_CHECK_TIMEOUT_MS);
    const ended = missed.out.find((o) => o.message.type === "focus:ended")?.message;
    expect(ended).toMatchObject({
      type: "focus:ended",
      focusSessionId: sid,
      reason: "check_missed",
      endedAt: confirmAt,
      focusedMinutes: 61,
    });
  });

  test("disconnect survives a reconnect at exactly 2 min and ends after more than 2 min", () => {
    const sim = makeSim();
    joinInLobby(sim, AN);
    sim.handle(AN, { type: "focus:start", clientMsgId: "dc-000001", rhythm: "free" }, T0);

    sim.disconnect(AN, T0 + 10 * 60_000);
    const rejoined = sim.join(
      { userId: AN, handle: "an", displayName: "An", look, role: "member" },
      T0 + 11 * 60_000,
    );
    const snap = rejoined.out.find((o) => o.message.type === "space:snapshot")?.message;
    expect(snap?.type === "space:snapshot" && snap.self.focusSession?.rhythm).toBe("free");

    sim.disconnect(AN, T0 + 20 * 60_000);
    const atGrace = sim.tick(T0 + 20 * 60_000 + FOCUS_DISCONNECT_GRACE_MS);
    expect(atGrace.out.some((o) => o.message.type === "focus:ended")).toBe(false);
    const expired = sim.tick(T0 + 20 * 60_000 + FOCUS_DISCONNECT_GRACE_MS + 1);
    const ended = expired.out.find((o) => o.message.type === "focus:ended")?.message;
    expect(ended).toMatchObject({
      type: "focus:ended",
      reason: "disconnected",
      endedAt: T0 + 20 * 60_000,
      focusedMinutes: 20,
    });
  });

  test("reconnect resends the pending check with the same checkId", () => {
    const sim = makeSim();
    joinInLobby(sim, AN);
    sim.handle(AN, { type: "focus:start", clientMsgId: "pending-0001", rhythm: "free" }, T0);
    const checkAt = T0 + FOCUS_CHECK_INTERVAL_MS;
    const check = sim.tick(checkAt).out.find((o) => o.message.type === "focus:check")?.message;
    if (check?.type !== "focus:check") throw new Error("expected focus:check");

    sim.disconnect(AN, checkAt + 1000);
    const reconnected = sim.join(
      { userId: AN, handle: "an", displayName: "An", look, role: "member" },
      checkAt + 2000,
    );
    expect(reconnected.out.find((o) => o.message.type === "focus:check")?.message).toMatchObject({
      type: "focus:check",
      focusSessionId: check.focusSessionId,
      checkId: check.checkId,
      deadline: check.deadline,
    });
  });

  test("a push answer while disconnected confirms the open check and is not asked again", () => {
    const sim = makeSim();
    joinInLobby(sim, AN);
    sim.handle(AN, { type: "focus:start", clientMsgId: "push-00001", rhythm: "free" }, T0);
    const checkAt = T0 + FOCUS_CHECK_INTERVAL_MS;
    const check = sim.tick(checkAt).out.find((o) => o.message.type === "focus:check")?.message;
    if (check?.type !== "focus:check") throw new Error("expected focus:check");

    sim.disconnect(AN, checkAt + 1000);
    expect(sim.isPendingFocusCheck(AN, check.focusSessionId, check.checkId)).toBe(true);
    const answered = sim.confirmFocus(
      AN,
      { focusSessionId: check.focusSessionId, checkId: check.checkId },
      checkAt + 60_000,
    );
    expect(answered.facts).toContainEqual(
      expect.objectContaining({ kind: "focus_confirmed", lastConfirmedAt: checkAt + 60_000 }),
    );
    expect(sim.isPendingFocusCheck(AN, check.focusSessionId, check.checkId)).toBe(false);

    const reconnected = sim.join(
      { userId: AN, handle: "an", displayName: "An", look, role: "member" },
      checkAt + 90_000,
    );
    expect(reconnected.out.some((o) => o.message.type === "focus:check")).toBe(false);
    expect(
      sim.tick(checkAt + FOCUS_CHECK_TIMEOUT_MS + 1).out.some((o) => o.message.type === "focus:ended"),
    ).toBe(false);
  });

  test("a push answer after the check deadline is rejected while disconnected", () => {
    const sim = makeSim();
    joinInLobby(sim, AN);
    sim.handle(AN, { type: "focus:start", clientMsgId: "late-00001", rhythm: "free" }, T0);
    const checkAt = T0 + FOCUS_CHECK_INTERVAL_MS;
    const check = sim.tick(checkAt).out.find((o) => o.message.type === "focus:check")?.message;
    if (check?.type !== "focus:check") throw new Error("expected focus:check");

    sim.disconnect(AN, checkAt + 9 * 60_000);
    const late = sim.confirmFocus(
      AN,
      { focusSessionId: check.focusSessionId, checkId: check.checkId },
      checkAt + FOCUS_CHECK_TIMEOUT_MS,
    );
    expect(late.facts.some((f) => f.kind === "focus_confirmed")).toBe(false);
    expect(sim.isPendingFocusCheck(AN, check.focusSessionId, check.checkId)).toBe(true);
  });

  test("replaceFocus ends session with replaced and 12-hour cap ends automatically", () => {
    const sim = makeSim();
    joinInLobby(sim, AN);
    sim.handle(AN, { type: "focus:start", clientMsgId: "rep-000001", rhythm: "free" }, T0);
    const replaced = sim.replaceFocus(AN, T0 + 5 * 60_000);
    expect(replaced.out.find((o) => o.message.type === "focus:ended")?.message).toMatchObject({
      type: "focus:ended",
      reason: "replaced",
      focusedMinutes: 5,
    });

    sim.handle(AN, { type: "focus:start", clientMsgId: "cap-000001", rhythm: "free" }, T0);
    let now = T0;
    for (let h = 1; h <= 11; h++) {
      now = T0 + h * FOCUS_CHECK_INTERVAL_MS;
      const chk = sim.tick(now).out.find((o) => o.message.type === "focus:check")?.message;
      if (chk?.type === "focus:check") {
        sim.handle(
          AN,
          { type: "focus:confirm", focusSessionId: chk.focusSessionId, checkId: chk.checkId },
          now,
        );
      }
    }
    const capped = sim.tick(T0 + FOCUS_MAX_MS);
    expect(capped.out.find((o) => o.message.type === "focus:ended")?.message).toMatchObject({
      type: "focus:ended",
      reason: "stopped",
      focusedMinutes: 720,
    });
  });
});

describe("SpaceSim shared zone rhythm (spec/04 §10, spec/02 §4.2)", () => {
  test("requires being in a zone and member role to start", () => {
    const sim = makeSim();
    joinInLobby(sim, AN);
    const outside = sim.handle(AN, { type: "rhythm:start", clientMsgId: "r-0000001", rhythm: "25_5" }, T0);
    expect(outside.out[0]?.message).toMatchObject({ type: "message:rejected", code: "not_in_zone" });

    joinInMeeting(sim, LAN, "guest");
    const guestStart = sim.handle(
      LAN,
      { type: "rhythm:start", clientMsgId: "r-0000002", rhythm: "25_5" },
      T0,
    );
    expect(guestStart.out[0]?.message).toMatchObject({ type: "message:rejected", code: "forbidden" });
  });

  test("joining midway starts focus on the shared cycle and counts only work time", () => {
    const sim = makeSim();
    joinInMeeting(sim, AN, "member");
    joinInMeeting(sim, MINH, "member");
    sim.handle(AN, { type: "rhythm:start", clientMsgId: "mid-start-01", rhythm: "25_5" }, T0);

    const joinAt = T0 + 27 * 60_000;
    const joined = sim.handle(MINH, { type: "rhythm:join", clientMsgId: "mid-join-01" }, joinAt);
    const started = joined.out.find((o) => o.message.type === "focus:started")?.message;
    expect(started).toMatchObject({
      type: "focus:started",
      focusSession: { rhythm: "25_5", startedAt: joinAt, zoneRhythmZoneId: TEST_ZONE_MEETING },
    });

    const stopped = sim.handle(MINH, { type: "focus:stop", clientMsgId: "mid-stop-01" }, T0 + 35 * 60_000);
    expect(stopped.out.find((o) => o.message.type === "focus:ended")?.message).toMatchObject({
      type: "focus:ended",
      focusedMinutes: 5,
    });
  });

  test("restored rhythm keeps its shared phase and expires after the empty-zone TTL", () => {
    const sim = makeSim();
    joinInMeeting(sim, MINH, "member");
    sim.restoreRhythm(
      {
        zoneId: TEST_ZONE_MEETING,
        rhythm: "25_5",
        startedAt: T0,
        startedBy: AN,
        ttlMs: 2 * 60_000,
      },
      T0 + 33 * 60_000,
    );
    expect(
      sim.snapshot(MINH, T0 + 33 * 60_000).zones.find((z) => z.zoneId === TEST_ZONE_MEETING)?.zoneRhythm,
    ).toMatchObject({ rhythm: "25_5", phase: "work", participantIds: [] });

    const expired = sim.tick(T0 + 41 * 60_000);
    expect(expired.out.find((o) => o.message.type === "rhythm:state")?.message).toMatchObject({
      type: "rhythm:state",
      zoneRhythm: null,
    });
  });

  test("the rhythm stops as soon as the last person leaves the zone", () => {
    const sim = makeSim();
    joinInMeeting(sim, AN, "member");
    sim.handle(AN, { type: "rhythm:start", clientMsgId: "empty-start-01", rhythm: "25_5" }, T0);

    const left = sim.leave(AN, T0 + 60_000);
    expect(left.out.find((o) => o.message.type === "rhythm:state")?.message).toMatchObject({
      type: "rhythm:state",
      zoneId: TEST_ZONE_MEETING,
      zoneRhythm: null,
    });

    joinInMeeting(sim, MINH, "member");
    expect(
      sim.snapshot(MINH, T0 + 61_000).zones.find((z) => z.zoneId === TEST_ZONE_MEETING)?.zoneRhythm ?? null,
    ).toBeNull();
  });

  test("a restored rhythm stops when the zone empties again, without waiting for the TTL", () => {
    const sim = makeSim();
    sim.restoreRhythm(
      { zoneId: TEST_ZONE_MEETING, rhythm: "25_5", startedAt: T0, startedBy: AN, ttlMs: 10 * 60_000 },
      T0 + 60_000,
    );
    joinInMeeting(sim, MINH, "member");
    const left = sim.leave(MINH, T0 + 2 * 60_000);
    expect(left.out.find((o) => o.message.type === "rhythm:state")?.message).toMatchObject({
      type: "rhythm:state",
      zoneRhythm: null,
    });
  });

  test("joining a rhythm changes an active focus session in place; leaving changes it to free", () => {
    const sim = makeSim();
    joinInMeeting(sim, AN, "member");
    const started = sim.handle(AN, { type: "focus:start", clientMsgId: "keep-start-01", rhythm: "free" }, T0);
    const ack = started.out.find((o) => o.message.type === "message:acked")?.message;
    const focusSessionId = ack?.type === "message:acked" ? ack.refId : undefined;

    const rhythmStart = sim.handle(
      AN,
      { type: "rhythm:start", clientMsgId: "keep-rhythm-01", rhythm: "50_10" },
      T0 + 1000,
    );
    expect(rhythmStart.out.find((o) => o.message.type === "focus:started")?.message).toMatchObject({
      type: "focus:started",
      focusSession: { focusSessionId, rhythm: "50_10" },
    });

    const left = sim.handle(AN, { type: "rhythm:leave", clientMsgId: "keep-leave-01" }, T0 + 2000);
    expect(left.out.find((o) => o.message.type === "focus:started")?.message).toMatchObject({
      type: "focus:started",
      focusSession: { focusSessionId, rhythm: "free", zoneRhythmZoneId: null },
    });
    expect(left.facts).toContainEqual({
      kind: "focus_rhythm_changed",
      focusSessionId: focusSessionId ?? "",
      userId: AN,
      rhythm: "free",
      rhythmSegments: [
        { rhythm: "free", anchorAt: T0, startedAt: T0 },
        { rhythm: "50_10", anchorAt: T0 + 1000, startedAt: T0 + 1000 },
        { rhythm: "free", anchorAt: T0 + 2000, startedAt: T0 + 2000 },
      ],
      zoneId: TEST_ZONE_MEETING,
      at: T0 + 2000,
    });
  });

  test("start, join, leave, stop permissions, phase transition, and auto-stop", () => {
    const sim = makeSim();
    joinInMeeting(sim, AN, "member");
    joinInMeeting(sim, MINH, "member");
    joinInMeeting(sim, LAN, "admin");

    const started = sim.handle(AN, { type: "rhythm:start", clientMsgId: "r-0000010", rhythm: "25_5" }, T0);
    const state1 = started.out.find((o) => o.message.type === "rhythm:state")?.message;
    expect(state1).toMatchObject({
      type: "rhythm:state",
      zoneId: TEST_ZONE_MEETING,
      zoneRhythm: {
        zoneId: TEST_ZONE_MEETING,
        rhythm: "25_5",
        startedBy: AN,
        phase: "work",
        phaseEndsAt: T0 + RHYTHM_SPECS["25_5"].workMs,
        participantIds: [AN],
      },
    });

    const dup = sim.handle(
      MINH,
      { type: "rhythm:start", clientMsgId: "r-0000011", rhythm: "50_10" },
      T0 + 1000,
    );
    expect(dup.out[0]?.message).toMatchObject({ type: "message:rejected", code: "rhythm_active" });

    const joined = sim.handle(MINH, { type: "rhythm:join", clientMsgId: "r-0000012" }, T0 + 2000);
    expect(joined.out.find((o) => o.message.type === "rhythm:state")?.message).toMatchObject({
      zoneRhythm: { participantIds: [AN, MINH] },
    });

    const snap = sim.snapshot(MINH, T0 + 2000);
    expect(snap.zones.find((z) => z.zoneId === TEST_ZONE_MEETING)?.zoneRhythm?.participantIds).toEqual([
      AN,
      MINH,
    ]);

    const minhStopDenied = sim.handle(MINH, { type: "rhythm:stop", clientMsgId: "r-0000013" }, T0 + 3000);
    expect(minhStopDenied.out[0]?.message).toMatchObject({ type: "message:rejected", code: "forbidden" });

    const breakTick = sim.tick(T0 + RHYTHM_SPECS["25_5"].workMs);
    expect(breakTick.out.find((o) => o.message.type === "rhythm:state")?.message).toMatchObject({
      zoneRhythm: { phase: "break" },
    });

    sim.leave(AN, T0 + RHYTHM_SPECS["25_5"].workMs + 1000);
    const minhStopAllowed = sim.handle(
      MINH,
      { type: "rhythm:stop", clientMsgId: "r-0000014" },
      T0 + RHYTHM_SPECS["25_5"].workMs + 2000,
    );
    expect(minhStopAllowed.out.find((o) => o.message.type === "rhythm:state")?.message).toMatchObject({
      type: "rhythm:state",
      zoneId: TEST_ZONE_MEETING,
      zoneRhythm: null,
    });

    const restartedAt = T0 + RHYTHM_SPECS["25_5"].workMs + 3000;
    sim.handle(LAN, { type: "rhythm:start", clientMsgId: "r-0000015", rhythm: "50_10" }, restartedAt);
    const leftLast = sim.handle(LAN, { type: "rhythm:leave", clientMsgId: "r-0000016" }, restartedAt + 1000);
    expect(leftLast.out.find((o) => o.message.type === "rhythm:state")?.message).toMatchObject({
      type: "rhythm:state",
      zoneRhythm: null,
    });

    const tStart = restartedAt + 2000;
    sim.handle(LAN, { type: "rhythm:start", clientMsgId: "r-0000017", rhythm: "50_10" }, tStart);
    const maxTick = sim.tick(tStart + ZONE_RHYTHM_MAX_MS);
    expect(maxTick.out.find((o) => o.message.type === "rhythm:state")?.message).toMatchObject({
      type: "rhythm:state",
      zoneRhythm: null,
    });
  });
});

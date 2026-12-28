import { describe, expect, test } from "bun:test";
import { PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol";
import { spaceErrorKind } from "#src/app/s/[spaceId]/_components/space-error.tsx";
import { inviteCodeFrom, safeNext } from "#src/lib/paths.ts";
import { ACK_RESEND_MS, AckQueue } from "#src/lib/world/ack-queue.ts";
import { reconnectDelay } from "#src/lib/world/backoff.ts";
import { IDLE_AWAY_MS, IdlePresence } from "#src/lib/world/idle-presence.ts";
import { HeldKeys, intentFromKeys, moveKey } from "#src/lib/world/input.ts";
import {
  DELTA_INTERVAL_MS,
  INTERPOLATION_DELAY_MS,
  positionAt,
  retarget,
  SNAP_DISTANCE_PX,
  WorldModel,
} from "#src/lib/world/model.ts";
import { bindBfcacheLifecycle, bindIdleActivity, presenceToResend } from "#src/lib/world/page-lifecycle.ts";
import { type SentMove, TickRunner } from "#src/lib/world/tick-runner.ts";

const ME = "0198a000-0000-7000-8000-0000000000a1";
const YOU = "0198a000-0000-7000-8000-0000000000b2";
const ZONE = "0198a000-0000-7000-8000-000000000001";

function avatar(userId: string, shortId: number, x: number, y: number) {
  return {
    userId,
    shortId,
    handle: `u${shortId}`,
    displayName: `Người ${shortId}`,
    look: {} as never,
    x,
    y,
    elevation: 0,
    dir: "down" as const,
    moving: false,
    presence: { state: "online" as const, activity: null },
    zoneId: null,
  };
}

function snapshot(): ServerMessage {
  return {
    type: "space:snapshot",
    spaceId: "s",
    tick: 1,
    t: 1,
    protocolVersion: PROTOCOL_VERSION,
    self: { userId: ME, shortId: 1, role: "owner", resumed: false, focusSession: null },
    spaceLevel: 1,
    avatars: [avatar(ME, 1, 100, 100), avatar(YOU, 2, 200, 100)],
    zones: [
      {
        zoneId: ZONE,
        mapKey: "meeting-a",
        name: "Phòng họp A",
        privacy: "open",
        mode: "talk",
        locked: false,
        lockedBy: null,
        zoneRhythm: null,
        activeMeetupId: null,
      },
    ],
    areas: [],
    spaceItems: [],
    activeMeetups: [],
  } as ServerMessage;
}

describe("reconnectDelay", () => {
  test("full jitter: random in [0, min(30 s, 500 ms * 2^n)]", () => {
    const lo = (n: number) => reconnectDelay(n, { random: () => 0 });
    const mid = (n: number) => reconnectDelay(n, { random: () => 0.5 });
    const hi = (n: number) => reconnectDelay(n, { random: () => 1 });
    expect(hi(0)).toBe(500);
    expect(lo(0)).toBe(0);
    expect(hi(1)).toBe(1000);
    expect(hi(3)).toBe(4000);
    expect(mid(3)).toBe(2000);
    expect(hi(6)).toBe(30_000);
    expect(hi(20)).toBe(30_000);
    expect(lo(20)).toBe(0);
  });
  test("retryAfterMs from the server is a floor", () => {
    expect(reconnectDelay(0, { random: () => 0, retryAfterMs: 5000 })).toBe(5000);
    expect(reconnectDelay(10, { random: () => 1, retryAfterMs: 1000 })).toBe(30_000);
  });
});

describe("input", () => {
  test("keys map to intents and opposite keys cancel", () => {
    expect(intentFromKeys(["w"])).toEqual({ dx: 0, dy: -1 });
    expect(intentFromKeys(["arrowright", "s"])).toEqual({ dx: 1, dy: 1 });
    expect(intentFromKeys(["a", "d"])).toEqual({ dx: 0, dy: 0 });
    expect(moveKey("KeyW")).toBe("w");
    expect(moveKey("ArrowLeft")).toBe("arrowleft");
    expect(moveKey("KeyX")).toBeNull();
    expect(moveKey("Process")).toBeNull();
  });

  test("held keys combine into one intent and clear on release", () => {
    const keys = new HeldKeys();
    keys.press("d");
    keys.press("s");
    expect(keys.intent()).toEqual({ dx: 1, dy: 1 });
    keys.release("d");
    expect(keys.intent()).toEqual({ dx: 0, dy: 1 });
    keys.releaseAll();
    expect(keys.intent()).toEqual({ dx: 0, dy: 0 });
  });

  test("releasing a key that is not held changes nothing", () => {
    const keys = new HeldKeys();
    keys.release("w");
    expect(keys.intent()).toEqual({ dx: 0, dy: 0 });
  });
});

describe("world model", () => {
  test("movement resumes on the new timeline after World restarts at a lower tick", () => {
    const model = new WorldModel();
    const message = snapshot();
    if (message.type !== "space:snapshot") throw new Error("Expected a snapshot");
    const sent: SentMove[] = [];
    const keys = new HeldKeys();
    const runner = new TickRunner({
      clock: model.clock,
      lead: model.lead,
      intent: () => keys.intent(),
      send: (move) => {
        sent.push(move);
        return true;
      },
      record: () => {},
    });
    model.apply({ ...message, t: 60_000, tick: 750 }, 0);
    model.recordPong({ clientT: 0, t: 60_000, tick: 750, late: 1 }, 0);
    keys.press("arrowright");
    runner.run(10);
    expect(sent).toEqual([{ tick: 754, dx: 1, dy: 0 }]);

    model.apply({ ...message, t: 64_000, tick: 15 }, 4000);
    runner.resync();
    runner.run(4010);
    expect(sent).toHaveLength(1);
    model.recordPong({ clientT: 4190, t: 64_200, tick: 18, late: 0 }, 4210);
    runner.run(4220);
    runner.run(4290);
    expect(sent.slice(1)).toEqual([
      { tick: 21, dx: 1, dy: 0 },
      { tick: 22, dx: 1, dy: 0 },
    ]);
    model.apply({ type: "avatars:delta", t: 64_410, tick: 21, avatars: [] }, 4420);
    expect(model.clock.tickTime(0)).toBeCloseTo(63_003, 6);
  });

  test("snapshot fills avatars and zones", () => {
    const m = new WorldModel();
    expect(m.apply(snapshot(), 0)).toBe("state");
    expect(m.selfShortId).toBe(1);
    expect(m.avatars.size).toBe(2);
    expect(m.zones.get(ZONE)?.name).toBe("Phòng họp A");
    expect(m.ready).toBe(true);
  });

  test("snapshot binds the recorder interactable to its built-in space item", () => {
    const message = snapshot();
    if (message.type !== "space:snapshot") throw new Error("Expected a snapshot");
    const spaceItemId = "0198a000-0000-7000-8000-0000000000c1";
    const model = new WorldModel();
    model.apply(
      {
        ...message,
        spaceItems: [
          {
            spaceItemId: "0198a000-0000-7000-8000-0000000000c2",
            itemKey: "radio",
            function: "radio",
            tx: 2,
            ty: 2,
            dir: "down",
            zoneId: ZONE,
            stored: false,
            level: 1,
            builtin: true,
            placedBy: null,
            state: null,
          },
          {
            spaceItemId,
            itemKey: "recorder",
            function: "recorder",
            tx: 16,
            ty: 5,
            dir: "down",
            zoneId: ZONE,
            stored: false,
            level: 1,
            builtin: true,
            placedBy: null,
            state: null,
          },
        ],
      },
      0,
    );
    expect(model.placedPurchases.has(spaceItemId)).toBe(true);
    expect(model.coffeeRadio?.spaceItemId).toBe("0198a000-0000-7000-8000-0000000000c2");
  });

  test("presence changes refresh only the named avatar, including its activity", () => {
    const model = new WorldModel();
    model.apply(snapshot(), 0);
    const presence = { state: "busy", activity: "focusing" } as const;
    expect(model.apply({ type: "presence:changed", userId: YOU, presence, t: 2 }, 1)).toBe("state");
    expect(model.byUser(YOU)?.presence).toEqual(presence);
    expect(model.self?.presence).toEqual({ state: "online", activity: null });
    model.apply({ type: "presence:changed", userId: ME, presence, t: 3 }, 2);
    expect(model.self?.presence).toEqual(presence);
    model.apply(snapshot(), 3);
    expect(model.self?.presence).toEqual({ state: "online", activity: null });
  });

  test("delta retargets avatars with ~100 ms interpolation delay, decodes dir/moving, ignores unknown ids", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    const c = m.apply(
      {
        type: "avatars:delta",
        tick: 2,
        t: 2,
        avatars: [
          [2, 232, 100, 0, 6],
          [99, 1, 1, 0, 0],
        ],
      } as ServerMessage,
      1000,
    );
    expect(c).toBe("positions");
    const you = m.byUser(YOU);
    expect(you?.dir).toBe("right");
    expect(you?.moving).toBe(true);
    expect(you && positionAt(you, 1000)).toEqual({ x: 200, y: 100 });
    expect(positionAt(you as never, 1000 + INTERPOLATION_DELAY_MS - DELTA_INTERVAL_MS / 2).x).toBeCloseTo(
      216,
      6,
    );
    expect(you && positionAt(you, 1000 + INTERPOLATION_DELAY_MS)).toEqual({ x: 232, y: 100 });
    expect(m.avatars.size).toBe(2);
  });

  test("position, pose and elevation use the same interpolation delay", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.apply({ type: "avatars:delta", tick: 2, t: 2, avatars: [[2, 232, 100, 1, 6]] } as ServerMessage, 1000);
    const you = m.byUser(YOU);
    if (!you) throw new Error("missing remote avatar");
    expect(you.elevation).toBe(1);
    expect(m.poseOf(you, 1000 + INTERPOLATION_DELAY_MS - 1)).toEqual({ dir: "down", moving: false });
    expect(m.elevationOf(you, 1000 + INTERPOLATION_DELAY_MS - 1)).toBe(0);
    expect(m.poseOf(you, 1000 + INTERPOLATION_DELAY_MS)).toEqual({ dir: "right", moving: true });
    expect(m.elevationOf(you, 1000 + INTERPOLATION_DELAY_MS)).toBe(1);
  });

  test("interpolation slides across buffered updates ~100 ms behind and snaps on teleport", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    const you = m.byUser(YOU);
    if (!you) throw new Error("missing");
    retarget(you, 232, 100, 1000);
    retarget(you, 264, 100, 1000 + DELTA_INTERVAL_MS);
    expect(positionAt(you, 1000 + INTERPOLATION_DELAY_MS).x).toBeCloseTo(232, 6);
    expect(positionAt(you, 1000 + INTERPOLATION_DELAY_MS + DELTA_INTERVAL_MS / 2).x).toBeCloseTo(248, 6);
    expect(positionAt(you, 1000 + INTERPOLATION_DELAY_MS + DELTA_INTERVAL_MS).x).toBeCloseTo(264, 6);
    retarget(you, 264 + SNAP_DISTANCE_PX + 1, 100, 2000);
    expect(positionAt(you, 2000)).toEqual({ x: 264 + SNAP_DISTANCE_PX + 1, y: 100 });
  });

  test("join, leave and zone lock/unlock", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.apply({ type: "avatar:joined", avatar: avatar("c", 3, 5, 5), t: 1 } as ServerMessage, 0);
    expect(m.avatars.size).toBe(3);
    m.apply({ type: "avatar:left", userId: "c", shortId: 3, t: 2 } as ServerMessage, 0);
    expect(m.avatars.size).toBe(2);
    m.apply({ type: "zone:entered", zoneId: ZONE, userId: ME, via: "walk", t: 3 } as ServerMessage, 0);
    expect(m.selfZoneId).toBe(ZONE);
    m.apply({ type: "zone:locked", zoneId: ZONE, byUserId: ME, t: 4 } as ServerMessage, 0);
    expect(m.zones.get(ZONE)?.locked).toBe(true);
    m.apply(
      { type: "zone:unlocked", zoneId: ZONE, byUserId: ME, reason: "manual", t: 5 } as ServerMessage,
      0,
    );
    expect(m.zones.get(ZONE)?.locked).toBe(false);
    m.apply({ type: "zone:left", zoneId: ZONE, userId: ME, t: 6 } as ServerMessage, 0);
    expect(m.selfZoneId).toBeNull();
  });

  test("knock flow: others' knocks are prompts, mine tracks the outcome", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.apply(
      { type: "zone:blocked", zoneId: ZONE, reason: "locked", canKnock: true, t: 1 } as ServerMessage,
      5,
    );
    expect(m.blocked?.canKnock).toBe(true);
    m.apply(
      {
        type: "zone:knocked",
        zoneId: ZONE,
        userId: ME,
        displayName: "Tôi",
        expiresAt: 9,
        t: 1,
      } as ServerMessage,
      0,
    );
    expect(m.myKnock).toEqual({ zoneId: ZONE, status: "pending" });
    m.apply(
      {
        type: "zone:knocked",
        zoneId: ZONE,
        userId: YOU,
        displayName: "Bạn",
        expiresAt: 9,
        t: 1,
      } as ServerMessage,
      0,
    );
    expect(m.knocks.map((k) => k.userId)).toEqual([YOU]);
    m.apply(
      {
        type: "zone:knock_answered",
        zoneId: ZONE,
        userId: YOU,
        outcome: "declined",
        byUserId: ME,
        passUntil: null,
        t: 2,
      } as ServerMessage,
      0,
    );
    expect(m.knocks).toEqual([]);
    m.apply(
      {
        type: "zone:knock_answered",
        zoneId: ZONE,
        userId: ME,
        outcome: "accepted",
        byUserId: YOU,
        passUntil: 99,
        t: 2,
      } as ServerMessage,
      0,
    );
    expect(m.myKnock?.status).toBe("accepted");
  });

  test("chat:removed drops the live message and remembers the id for loaded history", () => {
    const m = new WorldModel();
    m.apply(
      {
        type: "chat:message",
        chatMessage: {
          chatMessageId: "gone",
          channel: "space",
          spaceId: "s",
          zoneId: null,
          senderId: ME,
          toUserId: null,
          text: "sẽ xoá",
          mentions: [],
          mentionAll: false,
          fileIds: [],
          chatImageIds: [],
          t: 1,
        },
      } as ServerMessage,
      0,
    );
    expect(m.apply({ type: "chat:removed", chatMessageId: "gone", channel: "space", t: 2 }, 2)).toBe("state");
    expect(m.chat).toEqual([]);
    expect(m.removedChatIds.has("gone")).toBe(true);
  });

  test("chat de-duplicates by id and keeps order", () => {
    const m = new WorldModel();
    const msg = (id: string) =>
      ({
        type: "chat:message",
        chatMessage: {
          chatMessageId: id,
          channel: "space",
          spaceId: "s",
          zoneId: null,
          senderId: ME,
          toUserId: null,
          text: id,
          mentions: [],
          mentionAll: false,
          fileIds: [],
          chatImageIds: [],
          t: 1,
        },
      }) as ServerMessage;
    m.apply(msg("a"), 0);
    m.apply(msg("b"), 0);
    m.apply(msg("a"), 0);
    expect(m.chat.map((c) => c.chatMessageId)).toEqual(["a", "b"]);
  });

  test("pending chat clears on success and stays visible for retry after rejection", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.addPendingChat("cid-11111111", "space", "xin chào", 10);
    expect(m.pendingChat).toHaveLength(1);
    m.apply(
      {
        type: "chat:message",
        chatMessage: {
          chatMessageId: "m1",
          channel: "space",
          spaceId: "s",
          zoneId: null,
          senderId: ME,
          toUserId: null,
          text: "xin chào",
          mentions: [],
          mentionAll: false,
          fileIds: [],
          chatImageIds: [],
          t: 11,
        },
      } as ServerMessage,
      11,
    );
    expect(m.pendingChat).toHaveLength(0);
    expect(m.chat.map((c) => c.chatMessageId)).toEqual(["m1"]);

    m.addPendingChat("cid-22222222", "space", "gửi lại sau rớt mạng", 20);
    expect(m.apply({ type: "message:acked", clientMsgId: "cid-22222222", refId: "m2", t: 25 }, 25)).toBe(
      "state",
    );
    expect(m.pendingChat).toHaveLength(0);
    expect(m.chat.map((c) => c.chatMessageId)).toEqual(["m1", "m2"]);

    m.addPendingChat("cid-33333333", "space", "bị từ chối", 30, [YOU]);
    m.apply(
      { type: "message:rejected", clientMsgId: "cid-33333333", refType: "chat:send", code: "rate_limited" },
      31,
    );
    expect(m.pendingChat).toMatchObject([
      { clientMsgId: "cid-33333333", text: "bị từ chối", status: "rejected" },
    ]);
    expect(m.retryPendingChat("cid-33333333", "cid-44444444", 40)).toBe(true);
    expect(m.pendingChat).toMatchObject([
      {
        clientMsgId: "cid-44444444",
        text: "bị từ chối",
        status: "sending",
        createdAt: 40,
        mentions: [YOU],
      },
    ]);
  });

  test("pending chat keeps mention-all through rejection, retry and ack", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    m.addPendingChat("cid-55555555", "space", "họp nhé", 50, [], true);
    m.apply(
      { type: "message:rejected", clientMsgId: "cid-55555555", refType: "chat:send", code: "rate_limited" },
      51,
    );
    expect(m.retryPendingChat("cid-55555555", "cid-66666666", 60)).toBe(true);
    expect(m.pendingChat).toMatchObject([{ clientMsgId: "cid-66666666", mentionAll: true }]);
    m.apply({ type: "message:acked", clientMsgId: "cid-66666666", refId: "m6", t: 65 }, 65);
    expect(m.chat.find((c) => c.chatMessageId === "m6")?.mentionAll).toBe(true);
  });

  test("estimatedServerNow uses pong clock offset once measured", () => {
    const m = new WorldModel();
    expect(m.estimatedServerNow(1000, 9999)).toBe(9999);
    m.recordPong({ clientT: 100, t: 50_000, tick: 10, late: 0 }, 120);
    expect(m.estimatedServerNow(200, 9999)).toBe(50_090);
  });
});

describe("AckQueue and IdlePresence (spec/04 §4, §7)", () => {
  test("AckQueue resends after 5s and on reconnect until resolved", () => {
    const q = new AckQueue();
    const msg = {
      type: "chat:send" as const,
      clientMsgId: "11111111-1111-7111-8111-111111111111",
      channel: "space" as const,
      text: "hi",
    };
    q.enqueue(msg, 1000);
    expect(q.due(1000 + ACK_RESEND_MS - 1)).toEqual([]);
    expect(q.due(1000 + ACK_RESEND_MS)).toEqual([msg]);
    expect(q.due(1000 + ACK_RESEND_MS + 100)).toEqual([]);
    expect(q.allForReconnect(9000)).toEqual([msg]);
    q.resolve(msg.clientMsgId);
    expect(q.size).toBe(0);
    expect(q.due(20_000)).toEqual([]);
  });

  test("IdlePresence switches to away only after more than 10 minutes and online on activity without overriding busy", () => {
    const idle = new IdlePresence(0);
    expect(idle.check(IDLE_AWAY_MS)).toBeNull();
    expect(idle.check(IDLE_AWAY_MS + 1)).toBe("away");
    expect(idle.check(IDLE_AWAY_MS + 10_000)).toBeNull();
    expect(idle.recordActivity(IDLE_AWAY_MS + 20_000)).toBe("online");
    expect(idle.recordActivity(IDLE_AWAY_MS + 21_000)).toBeNull();
    idle.setManual("busy", IDLE_AWAY_MS + 25_000);
    expect(idle.check(IDLE_AWAY_MS * 3)).toBeNull();
    expect(idle.recordActivity(IDLE_AWAY_MS * 3 + 1000)).toBeNull();
    expect(presenceToResend(idle.current, "online")).toBe("busy");
    expect(presenceToResend(idle.current, "busy")).toBeNull();
    idle.setManual("online", IDLE_AWAY_MS * 4);
    expect(presenceToResend(idle.current, "busy")).toBe("online");
    expect(idle.check(IDLE_AWAY_MS * 5)).toBeNull();
    expect(idle.check(IDLE_AWAY_MS * 5 + 1)).toBe("away");
  });

  test("IdlePresence becomes online again after pointermove when away", () => {
    const idle = new IdlePresence(0);
    const target = new EventTarget();
    const sent: string[] = [];
    const unbind = bindIdleActivity(target, () => {
      const next = idle.recordActivity(IDLE_AWAY_MS + 5_000);
      if (next) sent.push(next);
    });
    expect(idle.check(IDLE_AWAY_MS + 1)).toBe("away");
    target.dispatchEvent(new Event("pointermove"));
    expect(sent).toEqual(["online"]);
    unbind();
    expect(idle.check(IDLE_AWAY_MS * 3)).toBe("away");
    target.dispatchEvent(new Event("pointermove"));
    expect(sent).toEqual(["online"]);
  });

  test("away is resent when a snapshot shows the server lost it", () => {
    const idle = new IdlePresence(0);
    expect(idle.check(IDLE_AWAY_MS + 1)).toBe("away");
    expect(presenceToResend(idle.current, "online")).toBe("away");
    expect(presenceToResend(idle.current, "away")).toBeNull();
    expect(presenceToResend(undefined, "online")).toBeNull();
  });

  test("pagehide stops the client and only a persisted pageshow starts it again", () => {
    const target = new EventTarget();
    const calls: string[] = [];
    const unbind = bindBfcacheLifecycle(target, {
      start: () => calls.push("start"),
      stop: () => calls.push("stop"),
    });
    const pageshow = (persisted: boolean) => Object.assign(new Event("pageshow"), { persisted });
    target.dispatchEvent(new Event("beforeunload"));
    expect(calls).toEqual([]);
    target.dispatchEvent(new Event("pagehide"));
    target.dispatchEvent(pageshow(false));
    expect(calls).toEqual(["stop"]);
    target.dispatchEvent(pageshow(true));
    expect(calls).toEqual(["stop", "start"]);
    unbind();
    target.dispatchEvent(new Event("pagehide"));
    target.dispatchEvent(pageshow(true));
    expect(calls).toEqual(["stop", "start"]);
  });

  test("spaceErrorKind maps protocol_mismatch and replaced distinctly", () => {
    expect(spaceErrorKind("protocol_mismatch")).toBe("protocol_mismatch");
    expect(spaceErrorKind("replaced")).toBe("replaced");
    expect(spaceErrorKind("removed")).toBe("kicked");
  });
});

describe("paths", () => {
  test("safeNext blocks open redirects", () => {
    expect(safeNext("/s/abc")).toBe("/s/abc");
    expect(safeNext("//evil.com")).toBe("/");
    expect(safeNext("https://evil.com")).toBe("/");
    expect(safeNext(null)).toBe("/");
    expect(safeNext("/\\evil.com")).toBe("/");
    expect(safeNext("/\t/evil.com")).toBe("/");
    expect(safeNext("/s/abc?x=1#y")).toBe("/s/abc?x=1#y");
    expect(safeNext("/.//evil.com")).toBe("/");
    expect(safeNext("/a/../s/abc")).toBe("/s/abc");
  });
  test("inviteCodeFrom takes a code or a pasted link", () => {
    expect(inviteCodeFrom(" abc123 ")).toBe("abc123");
    expect(inviteCodeFrom("http://localhost:3000/invite/abc123?x=1")).toBe("abc123");
    expect(inviteCodeFrom("http://localhost:3000/other")).toBe("");
  });
});

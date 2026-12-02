import { describe, expect, test } from "bun:test";
import type { ServerMessage } from "@xom/protocol";
import { inviteCodeFrom, safeNext } from "#src/lib/paths.ts";
import { reconnectDelay } from "#src/lib/world/backoff.ts";
import { InputRepeater, type Intent, intentFromKeys, moveKey, REPEAT_MS } from "#src/lib/world/input.ts";
import {
  DELTA_INTERVAL_MS,
  positionAt,
  retarget,
  SNAP_DISTANCE_PX,
  WorldModel,
} from "#src/lib/world/model.ts";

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
    protocolVersion: 1,
    self: { userId: ME, shortId: 1, role: "owner", resumed: false, lastSeq: 0, focusSession: null },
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

  test("two direction changes within 50 ms emit one message; the latest goes out when the gap ends", () => {
    const sent: Intent[] = [];
    const r = new InputRepeater((i) => sent.push(i));
    r.press("d", 0);
    r.press("s", 10);
    r.release("d", 20);
    expect(sent.length).toBe(1);
    r.tick(30);
    expect(sent.length).toBe(1);
    r.tick(50);
    expect(sent).toEqual([
      { dx: 1, dy: 0 },
      { dx: 0, dy: 1 },
    ]);
  });

  test("sends on change, repeats while held, stops once on release", () => {
    const sent: Intent[] = [];
    const r = new InputRepeater((i) => sent.push(i));
    r.press("d", 0);
    expect(sent).toEqual([{ dx: 1, dy: 0 }]);
    r.tick(50); // too early
    expect(sent.length).toBe(1);
    r.tick(REPEAT_MS);
    expect(sent.length).toBe(2);
    r.tick(REPEAT_MS + 50);
    expect(sent.length).toBe(2);
    r.tick(REPEAT_MS * 2);
    expect(sent.length).toBe(3);
    // the server TTL is 300 ms: never wait longer than that between resends
    expect(REPEAT_MS).toBeLessThan(300);
    r.press("s", 260);
    expect(sent.at(-1)).toEqual({ dx: 1, dy: 1 });
    r.releaseAll(320);
    expect(sent.at(-1)).toEqual({ dx: 0, dy: 0 });
    const n = sent.length;
    r.tick(1000);
    r.tick(2000);
    expect(sent.length).toBe(n); // idle: nothing more
  });

  test("releasing an unrelated key does not send", () => {
    const sent: Intent[] = [];
    const r = new InputRepeater((i) => sent.push(i));
    r.release("w", 0);
    expect(sent).toEqual([]);
  });
});

describe("world model", () => {
  test("snapshot fills avatars and zones", () => {
    const m = new WorldModel();
    expect(m.apply(snapshot(), 0)).toBe("state");
    expect(m.selfShortId).toBe(1);
    expect(m.avatars.size).toBe(2);
    expect(m.zones.get(ZONE)?.name).toBe("Phòng họp A");
    expect(m.ready).toBe(true);
  });

  test("delta retargets avatars, decodes dir and moving bit, ignores unknown ids", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    // state: dir index 2 (right) | moving bit 4
    const c = m.apply(
      {
        type: "avatars:delta",
        tick: 2,
        t: 2,
        avatars: [
          [2, 232, 100, 6, 0],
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
    expect(positionAt(you as never, 1000 + DELTA_INTERVAL_MS / 2).x).toBeCloseTo(216, 6);
    expect(you && positionAt(you, 1000 + 10 * DELTA_INTERVAL_MS)).toEqual({ x: 232, y: 100 });
    expect(m.avatars.size).toBe(2);
  });

  test("a new delta glides from the currently drawn position; a teleport snaps", () => {
    const m = new WorldModel();
    m.apply(snapshot(), 0);
    const you = m.byUser(YOU);
    if (!you) throw new Error("missing");
    retarget(you, 232, 100, 0);
    const mid = DELTA_INTERVAL_MS / 2;
    retarget(you, 264, 100, mid);
    expect(you.fromX).toBeCloseTo(216, 6);
    retarget(you, 264 + SNAP_DISTANCE_PX + 1, 100, mid + 1000);
    expect(positionAt(you, mid + 1000)).toEqual({ x: 264 + SNAP_DISTANCE_PX + 1, y: 100 });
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
          fileId: null,
          t: 1,
        },
      }) as ServerMessage;
    m.apply(msg("a"), 0);
    m.apply(msg("b"), 0);
    m.apply(msg("a"), 0);
    expect(m.chat.map((c) => c.chatMessageId)).toEqual(["a", "b"]);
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
    // "/./" is collapsed while parsing, leaving "//evil.com": only the final check catches it
    expect(safeNext("/.//evil.com")).toBe("/");
    expect(safeNext("/a/../s/abc")).toBe("/s/abc");
  });
  test("inviteCodeFrom takes a code or a pasted link", () => {
    expect(inviteCodeFrom(" abc123 ")).toBe("abc123");
    expect(inviteCodeFrom("http://localhost:3000/invite/abc123?x=1")).toBe("abc123");
    expect(inviteCodeFrom("http://localhost:3000/other")).toBe("");
  });
});

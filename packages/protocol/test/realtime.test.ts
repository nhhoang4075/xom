import { describe, expect, test } from "bun:test";
import { decode } from "@msgpack/msgpack";
import {
  decodeClientMessage,
  decodeServerMessage,
  encodeClientMessage,
  encodeMessage,
  encodeServerMessage,
} from "#src/codec.ts";
import { clientExamples, ids, serverExamples } from "#src/examples.ts";
import {
  ClientMessage,
  messageDefs,
  PROTOCOL_VERSION,
  ServerMessage,
  TABLE_TENNIS_MAX_SPECTATORS,
} from "#src/realtime/index.ts";

const examples: Record<string, Record<string, unknown>> = { ...clientExamples, ...serverExamples };

const IMPERATIVE = new Set([
  "ping",
  "join",
  "leave",
  "move",
  "unstuck",
  "view",
  "set",
  "send",
  "lock",
  "unlock",
  "knock",
  "cancel_knock",
  "answer",
  "renew",
  "start",
  "stop",
  "confirm",
  "set_state",
  "set_publishing",
  "mute_member",
  "aim",
  "swing",
  "rematch",
  "watch",
  "unwatch",
  "request",
  "consent",
]);
const NOUNS = new Set([
  "pong",
  "closing",
  "snapshot",
  "delta",
  "message",
  "history",
  "check",
  "state",
  "spectator_state",
  "starting",
]);
const IRREGULAR_PAST = new Set(["left", "sent", "shown", "given"]);
const BANNED = /\b(room|player|event|session|chunk|pomodoro|state_delta)\b/;

test("protocol version reflects breaking realtime contract changes", () => {
  expect(PROTOCOL_VERSION).toBe(8);
});

test("meetup:rsvp_changed carries nonnegative answer counts", () => {
  const message = serverExamples["meetup:rsvp_changed"];
  expect(ServerMessage.safeParse(message).success).toBe(true);
  expect(ServerMessage.safeParse({ ...message, counts: { yes: 1, maybe: -1, no: 0 } }).success).toBe(false);
});

describe("message names", () => {
  test("type follows entity:verb in snake_case, no duplicates", () => {
    const seen = new Set<string>();
    for (const d of messageDefs) {
      expect(d.type).toMatch(/^[a-z]+(?:_[a-z]+)*:[a-z]+(?:_[a-z]+)*$/);
      expect(d.type.replace(":", " ")).not.toMatch(BANNED);
      expect(seen.has(d.type)).toBe(false);
      seen.add(d.type);
    }
  });
  test("C→S uses imperative verbs, S→C uses past tense or state nouns", () => {
    for (const d of messageDefs) {
      const verb = d.type.split(":")[1] as string;
      if (d.direction === "c2s")
        expect({ type: d.type, ok: IMPERATIVE.has(verb) }).toEqual({ type: d.type, ok: true });
      else {
        const last = verb.split("_").at(-1) as string;
        const ok = last.endsWith("ed") || NOUNS.has(verb) || IRREGULAR_PAST.has(last);
        expect({ type: d.type, ok }).toEqual({ type: d.type, ok: true });
      }
    }
  });
  test("the ClientMessage/ServerMessage unions cover exactly every message of their direction", () => {
    const c: string[] = ClientMessage.options.map((o) => o.shape.type.value).sort();
    const s: string[] = ServerMessage.options.map((o) => o.shape.type.value).sort();
    expect(c).toEqual(
      messageDefs
        .filter((d) => d.direction === "c2s")
        .map((d) => d.type)
        .sort(),
    );
    expect(s).toEqual(
      messageDefs
        .filter((d) => d.direction === "s2c")
        .map((d) => d.type)
        .sort(),
    );
  });
  test("every C→S has a rate limit; ack messages carry clientMsgId", () => {
    for (const d of messageDefs.filter((x) => x.direction === "c2s")) {
      expect(d.rate).toBeDefined();
      if (d.ack) expect(Object.keys(d.schema.shape)).toContain("clientMsgId");
    }
  });
});

describe("table tennis spectators (spec/04 §10a)", () => {
  const snapshot = serverExamples["table_tennis:spectator_state"];
  const { match } = snapshot;

  test("watch actions use the joined space and the existing table action limit", () => {
    expect(TABLE_TENNIS_MAX_SPECTATORS).toBe(8);
    for (const type of ["table_tennis:watch", "table_tennis:unwatch"] as const) {
      const request = clientExamples[type];
      expect(messageDefs.find((d) => d.type === type)?.rate).toEqual({ max: 4, perMs: 1000 });
      expect(ClientMessage.parse({ ...request, spaceId: "other", seat: "north" })).toEqual(request);
      for (const tableKey of ["", "invalid/key", "a".repeat(65)]) {
        expect(ClientMessage.safeParse({ type, tableKey }).success).toBe(false);
      }
    }
  });

  test("spectators receive both display names without user IDs or rematch votes", () => {
    expect(match.north.name).toBe("An");
    expect(match.south.name).toBe("Minh");
    const north = { ...match.north, userId: ids.an, ready: true };
    const south = { ...match.south, userId: ids.minh, ready: false };
    const frame = encodeServerMessage({ ...snapshot, match: { ...match, north, south } });
    expect(decode(frame)).toEqual(snapshot);
    for (const end of ["north", "south"] as const) {
      for (const name of [undefined, null, " ", "a".repeat(51)]) {
        const paddle = { ...match[end], name };
        expect(ServerMessage.safeParse({ ...snapshot, match: { ...match, [end]: paddle } }).success).toBe(
          false,
        );
      }
    }
    for (const patch of [
      { north: null },
      { south: null },
      { phase: "waiting" },
      { phase: "ended" },
      { ball: { ...match.ball, x: -1 } },
      { matchId: "invalid" },
    ]) {
      expect(ServerMessage.safeParse({ ...snapshot, match: { ...match, ...patch } }).success).toBe(false);
    }
  });

  test("viewer frames cannot substitute for player frames or commands", () => {
    expect(ClientMessage.safeParse(snapshot).success).toBe(false);
    expect(ServerMessage.safeParse({ ...snapshot, type: "table_tennis:state" }).success).toBe(false);
    expect(ServerMessage.safeParse({ ...snapshot, match: null }).success).toBe(false);
    expect(ServerMessage.parse({ type: "table_tennis:state", match: null })).toEqual({
      type: "table_tennis:state",
      match: null,
    });
    const { spin: _spin, ...legacy } = clientExamples["table_tennis:swing"];
    expect(ClientMessage.parse(legacy)).toEqual({ ...legacy, spin: 0 });
  });
});

describe("valid examples", () => {
  test("each message has exactly one example", () => {
    expect(Object.keys(examples).sort()).toEqual(messageDefs.map((d) => d.type).sort());
  });
  test("zone:unlock accepts an optional target zone", () => {
    const unlock = clientExamples["zone:unlock"];
    expect(ClientMessage.safeParse(unlock).success).toBe(true);
    expect(ClientMessage.safeParse({ ...unlock, zoneId: clientExamples["zone:knock"].zoneId }).success).toBe(
      true,
    );
  });
  test("zone:unlocked accepts no_unlocker as an automatic reason", () => {
    const unlocked = serverExamples["zone:unlocked"];
    expect(ServerMessage.safeParse({ ...unlocked, reason: "no_unlocker" }).success).toBe(true);
  });
  for (const d of messageDefs) {
    test(`${d.type}: parses and round-trips through MessagePack`, () => {
      const ex = examples[d.type];
      expect(d.schema.safeParse(ex).success).toBe(true);
      if (d.direction === "c2s") {
        const bytes = encodeClientMessage(ex as ClientMessage);
        const back = decodeClientMessage(bytes);
        expect(back).toEqual({ ok: true, message: ClientMessage.parse(ex) });
      } else {
        const bytes = encodeServerMessage(ex as ServerMessage);
        const back = decodeServerMessage(bytes);
        expect(back).toEqual({ ok: true, message: ServerMessage.parse(ex) });
      }
    });
  }
});

describe("invalid examples are rejected", () => {
  for (const d of messageDefs) {
    test(`${d.type}: missing required field, wrong type`, () => {
      const ex = examples[d.type] as Record<string, unknown>;
      const union = d.direction === "c2s" ? ClientMessage : ServerMessage;
      expect(union.safeParse({ ...ex, type: "nope:nope" }).success).toBe(false);
      const { type: _t, ...noType } = ex;
      expect(union.safeParse(noType).success).toBe(false);
      for (const [key, field] of Object.entries(d.schema.shape)) {
        if (
          key === "type" ||
          (field as { safeParse: (v: unknown) => { success: boolean } }).safeParse(undefined).success
        )
          continue;
        const { [key]: _drop, ...rest } = ex;
        expect({ key, ok: d.schema.safeParse(rest).success }).toEqual({ key, ok: false });
      }
    });
  }
  const bad: [string, Record<string, unknown>][] = [
    ["avatar:move dx outside -1..1", { ...clientExamples["avatar:move"], dx: 2 }],
    ["avatar:move negative tick", { ...clientExamples["avatar:move"], tick: -1 }],
    ["avatar:move sends coordinates instead of a direction", { type: "avatar:move", tick: 1, x: 10, y: 10 }],
    ["chat:send empty text", { ...clientExamples["chat:send"], text: "   " }],
    ["chat:send text too long", { ...clientExamples["chat:send"], text: "a".repeat(2001) }],
    [
      "chat:send 11 mentions",
      {
        ...clientExamples["chat:send"],
        mentions: Array(11).fill(serverExamples["chat:message"].chatMessage.senderId),
      },
    ],
    ["zone:knock zoneId is not a UUIDv7", { ...clientExamples["zone:knock"], zoneId: "123" }],
    ["space:join protocolVersion 0", { ...clientExamples["space:join"], protocolVersion: 0 }],
    ["presence:set offline", { type: "presence:set", state: "offline" }],
    ["rhythm:start with the free rhythm", { ...clientExamples["rhythm:start"], rhythm: "free" }],
    ["focus:start with an unknown rhythm", { ...clientExamples["focus:start"], rhythm: "pomodoro" }],
    ["camera:view with an unknown zoom", { ...clientExamples["camera:view"], zoomLevel: "huge" }],
    [
      "item:set_state with an unknown function",
      { ...clientExamples["item:set_state"], state: { function: "sofa" } },
    ],
  ];
  for (const [name, msg] of bad) test(name, () => expect(ClientMessage.safeParse(msg).success).toBe(false));
  test("avatars:delta tuple missing an element", () => {
    expect(
      ServerMessage.safeParse({ ...serverExamples["avatars:delta"], avatars: [[3, 400, 256]] }).success,
    ).toBe(false);
  });
  test("chat:history over 50 messages", () => {
    const h = serverExamples["chat:history"];
    expect(ServerMessage.safeParse({ ...h, chatMessages: Array(51).fill(h.chatMessages[0]) }).success).toBe(
      false,
    );
  });
});

describe("codec", () => {
  test("bytes that are not MessagePack", () => {
    expect(decodeClientMessage(new Uint8Array([0xc1])).ok).toBe(false);
  });
  test("an oversized frame is rejected before decoding", () => {
    const r = decodeClientMessage(encodeMessage({ type: "chat:send", text: "a".repeat(5000) }));
    expect(r).toEqual({ ok: false, reason: "too_large" });
  });
  test("an invalid message returns its type so the world can send message:rejected", () => {
    const r = decodeClientMessage(encodeMessage({ type: "avatar:move", tick: -1, dx: 0, dy: 0 }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.type).toBe("avatar:move");
  });
  test("encode rejects an invalid message when validating", () => {
    expect(() => encodeServerMessage({ type: "zone:left" } as never)).toThrow();
  });
  test("avatars:delta stays compact: 50 avatars < 600 bytes", () => {
    const avatars = Array.from(
      { length: 50 },
      (_, i) => [i, 1000 + i * 7, 2000 + i * 3, 0, 4] as [number, number, number, number, number],
    );
    const bytes = encodeServerMessage(
      { type: "avatars:delta", tick: 123456, t: 1_792_224_000_000, avatars },
      { validate: false },
    );
    expect(bytes.byteLength).toBeLessThan(600);
  });
});

test("recorder:state distinguishes a provider limit from the two-hour stop (F-MED-11)", () => {
  const idle = serverExamples["recorder:state"];
  for (const reason of ["limit_reached", "time_limit"] as const) {
    const message = { ...idle, recording: null, reason };
    const result = decodeServerMessage(encodeServerMessage(message));
    expect(result.ok && result.message).toEqual(message);
  }
  expect(ServerMessage.safeParse({ ...idle, reason: "LIMIT_REACHED" }).success).toBe(false);
});

test("recorder:state carries requester_left when the requester leaves before REC (F-MED-11)", () => {
  const message = ServerMessage.parse({
    ...serverExamples["recorder:state"],
    recording: null,
    reason: "requester_left",
  });
  const result = decodeServerMessage(encodeServerMessage(message));
  expect(result.ok && result.message).toEqual(message);
});

test("avatar:joined marks a real person with human; the flag may be missing", () => {
  const joined = serverExamples["avatar:joined"] as { avatar: Record<string, unknown> };
  for (const human of [true, false, undefined]) {
    const avatar = human === undefined ? joined.avatar : { ...joined.avatar, human };
    const message = ServerMessage.parse({ ...joined, avatar });
    const result = decodeServerMessage(encodeServerMessage(message));
    expect(result.ok && result.message).toEqual(message);
  }
  expect(ServerMessage.safeParse({ ...joined, avatar: { ...joined.avatar, human: "yes" } }).success).toBe(
    false,
  );
});

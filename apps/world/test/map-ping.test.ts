import { describe, expect, test } from "bun:test";
import { Conn } from "#src/connection.ts";
import { createMapPingHandler } from "#src/map-ping.ts";
import { createMessageHandler, type MessageHandlerDeps } from "#src/message-handler.ts";
import type { SpaceRuntime } from "#src/space-registry.ts";

function room(spaceId = "space-a") {
  const conns = new Map<string, Conn>();
  const avatars = new Map<string, { zoneId: string | null }>();
  const occupants = new Map<string, string[]>();
  const sim = {
    map: {
      widthPx: 96,
      heightPx: 64,
      zoneIdAt: (tx: number) => (tx === 0 ? "room-a" : tx === 1 ? "room-b" : null),
    },
    avatarOf: (id: string) => avatars.get(id),
    occupantsOf: (id: string) => occupants.get(id) ?? [],
    lobbyOccupants: () => [...avatars].filter(([, avatar]) => avatar.zoneId === null).map(([id]) => id),
  };
  const runtime = { conns, sim } as unknown as SpaceRuntime;
  const add = (id: string, zoneId: string | null, state: Conn["state"] = "joined") => {
    const conn = new Conn(id, spaceId, "member", 0);
    conn.state = state;
    conn.runtime = runtime;
    conns.set(id, conn);
    avatars.set(id, { zoneId });
    if (zoneId !== null) occupants.set(zoneId, [...(occupants.get(zoneId) ?? []), id]);
    return conn;
  };
  return { runtime, add, occupants, avatars };
}

function setup() {
  const received: { userId: string; spaceId: string; message: unknown }[] = [];
  const rejected: { userId: string; code: string; retryAfterMs?: number }[] = [];
  const ping = createMapPingHandler(
    (conn, message) => received.push({ userId: conn.userId, spaceId: conn.spaceId, message }),
    (conn, _type, code, extra) => rejected.push({ userId: conn.userId, code, ...extra }),
  );
  return { ping, received, rejected };
}

const request = (x: number, y: number) => ({ type: "map_ping:send" as const, x, y });

describe("map pings", () => {
  test("the World message handler rejects a ping before join and serves it afterwards", async () => {
    const { add } = room();
    const sender = add("sender", "room-a", "await_join");
    const messages: unknown[] = [];
    const rejected: string[] = [];
    const deps = {
      now: () => 6_000,
      sendTo: (_conn, message) => messages.push(message),
      reject: (_conn, _type, code) => rejected.push(code),
    } satisfies Pick<MessageHandlerDeps, "now" | "sendTo" | "reject">;
    const handle = createMessageHandler(deps as unknown as MessageHandlerDeps);

    await handle(sender, request(12, 12));
    expect(rejected).toEqual(["not_joined"]);
    expect(messages).toEqual([]);

    sender.state = "joined";
    await handle(sender, request(12, 12));
    expect(messages).toEqual([
      { type: "map_ping:shown", x: 12, y: 12, zoneId: "room-a", t: 6_000, expiresAt: 9_000 },
    ]);
  });

  test("only joined same-room occupants see the same position and 3-second expiry", () => {
    const { runtime, add, occupants } = room();
    const sender = add("sender", "room-a");
    add("peer", "room-a");
    add("joining", "room-a", "joining");
    add("closing", "room-a").closing = true;
    add("outside", "room-b");
    add("lobby", null);
    occupants.get("room-a")?.push("outside", "missing");
    const { ping, received, rejected } = setup();

    ping.handle(sender, runtime, request(31, 12), 5_000);

    expect(rejected).toEqual([]);
    expect(received.map((item) => item.userId)).toEqual(["sender", "peer"]);
    for (const item of received) {
      expect(item.message).toEqual({
        type: "map_ping:shown",
        x: 31,
        y: 12,
        zoneId: "room-a",
        t: 5_000,
        expiresAt: 8_000,
      });
    }
  });

  test("a lobby ping reaches only joined lobby occupants and never a room", () => {
    const { runtime, add } = room();
    const sender = add("sender", null);
    add("peer", null);
    add("inside", "room-a");
    add("joining", null, "joining");
    const { ping, received, rejected } = setup();

    ping.handle(sender, runtime, request(64, 12), 5_000);

    expect(rejected).toEqual([]);
    expect(received.map((item) => item.userId)).toEqual(["sender", "peer"]);
    expect(received[0]?.message).toEqual({
      type: "map_ping:shown",
      x: 64,
      y: 12,
      zoneId: null,
      t: 5_000,
      expiresAt: 8_000,
    });
  });

  test("rejects a lobby sender pointing into a room and a room sender pointing into the lobby", () => {
    const { runtime, add } = room();
    const lobby = add("lobby", null);
    const sender = add("sender", "room-a");
    const { ping, received, rejected } = setup();

    ping.handle(lobby, runtime, request(12, 12), 5_000);
    ping.handle(sender, runtime, request(64, 12), 5_000);

    expect(received).toEqual([]);
    expect(rejected.map(({ code }) => code)).toEqual(["not_in_zone", "not_in_zone"]);
  });

  test("rejects invalid coordinates, room boundaries and nonjoined or replaced sockets", () => {
    const { runtime, add, avatars } = room();
    const sender = add("sender", "room-a");
    const joining = add("joining", "room-a", "joining");
    const noAvatar = add("no-avatar", "room-a");
    avatars.delete(noAvatar.userId);
    const replaced = add("replaced", "room-a");
    add("replaced", "room-a");
    const { ping, received, rejected } = setup();

    for (const [x, y] of [
      [Number.NaN, 12],
      [12, Number.POSITIVE_INFINITY],
      [-1, 12],
      [12, -1],
      [96, 12],
      [12, 64],
    ] as const)
      ping.handle(sender, runtime, request(x, y), 5_000);
    ping.handle(sender, runtime, request(32, 12), 5_000);
    ping.handle(sender, runtime, request(64, 12), 5_000);
    ping.handle(joining, runtime, request(12, 12), 5_000);
    ping.handle(noAvatar, runtime, request(12, 12), 5_000);
    ping.handle(replaced, runtime, request(12, 12), 5_000);

    expect(received).toEqual([]);
    expect(rejected.map(({ code }) => code)).toEqual([
      ...Array.from({ length: 6 }, () => "validation_failed"),
      "not_in_zone",
      "not_in_zone",
      "not_joined",
      "not_joined",
      "not_joined",
    ]);
  });

  test("limits by user across sockets and spaces without throttling a different user", () => {
    const first = room();
    const second = room("space-b");
    const sender = first.add("sender", "room-a");
    const otherSocket = second.add("sender", "room-a");
    const peer = second.add("peer", "room-a");
    const { ping, received, rejected } = setup();

    ping.handle(sender, first.runtime, request(12, 12), 5_000);
    ping.sweep(5_999);
    ping.handle(otherSocket, second.runtime, request(12, 12), 5_999);
    ping.handle(peer, second.runtime, request(12, 12), 5_999);
    ping.sweep(6_000);
    ping.handle(otherSocket, second.runtime, request(12, 12), 6_000);

    expect(rejected).toEqual([{ userId: "sender", code: "rate_limited", retryAfterMs: 1 }]);
    expect(received.map(({ spaceId }) => spaceId)).toEqual([
      "space-a",
      "space-b",
      "space-b",
      "space-b",
      "space-b",
    ]);
  });
});

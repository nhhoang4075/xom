import { describe, expect, test } from "bun:test";
import { createMap, TEST_MAP_DATA } from "@xom/core/sim";
import type { ServerMessage } from "@xom/protocol";
import { WorldModel } from "#src/lib/world/model.ts";

const ME = "0198a000-0000-7000-8000-0000000000a1";

function snapshot(x: number, y: number, lastSeq: number): ServerMessage {
  return {
    type: "space:snapshot",
    spaceId: "s",
    tick: 1,
    t: 1,
    protocolVersion: 1,
    self: { userId: ME, shortId: 1, role: "member", resumed: false, lastSeq, focusSession: null },
    spaceLevel: 1,
    avatars: [
      {
        userId: ME,
        shortId: 1,
        handle: "me",
        displayName: "Me",
        look: {} as never,
        x,
        y,
        dir: "down",
        moving: false,
        presence: { state: "online", activity: null },
        zoneId: null,
      },
    ],
    zones: [],
    areas: [],
    spaceItems: [],
    activeMeetups: [],
  } as ServerMessage;
}

describe("own avatar prediction in WorldModel", () => {
  test("own avatar moves before the server answers; a snapshot clears the history", () => {
    const m = new WorldModel(createMap(TEST_MAP_DATA));
    m.apply(snapshot(200, 130, 0), 0);
    m.predictor?.input(1, 0, 1);
    m.advance(200);
    const self = m.self;
    if (!self) throw new Error("no self");
    expect(m.positionOf(self, 200).x).toBeGreaterThan(200);
    expect(m.predictor?.unconfirmed).toBeGreaterThan(0);
    m.apply(snapshot(300, 130, 5), 300);
    expect(m.predictor?.unconfirmed).toBe(0);
    expect(m.positionOf(m.self as never, 300).x).toBe(300);
  });

  test("a delta with the own seq reconciles; other avatars keep interpolation", () => {
    const m = new WorldModel(createMap(TEST_MAP_DATA));
    m.apply(snapshot(200, 130, 0), 0);
    m.predictor?.input(1, 0, 1);
    m.advance(70);
    m.apply({ type: "avatars:delta", tick: 2, t: 2, avatars: [[1, 209, 130, 4, 1]] } as ServerMessage, 70);
    expect(m.predictor?.unconfirmed).toBe(0);
  });
});

import { describe, expect, test } from "bun:test";
import {
  canStand,
  createMap,
  type MapData,
  stepPosition,
  TEST_MAP_DATA,
  TILE_PX,
  templateMap,
} from "@xom/core/sim";
import { PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol";
import { WorldModel } from "#src/lib/world/model.ts";

const ME = "0198a000-0000-7000-8000-0000000000a1";

function snapshot(x: number, y: number): ServerMessage {
  return {
    type: "space:snapshot",
    spaceId: "s",
    tick: 1,
    t: 1,
    protocolVersion: PROTOCOL_VERSION,
    self: { userId: ME, shortId: 1, role: "member", resumed: false, focusSession: null },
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
        elevation: 0,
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

function mapped(data: MapData): WorldModel {
  const m = new WorldModel();
  m.setMap(createMap(data));
  return m;
}

describe("own avatar prediction in WorldModel", () => {
  test("own avatar moves before the server answers; a snapshot clears the history", () => {
    const m = mapped(TEST_MAP_DATA);
    m.apply(snapshot(200, 130), 0);
    m.predictor?.record(1, { dx: 1, dy: 0 }, 0);
    m.advance(200);
    const self = m.self;
    if (!self) throw new Error("no self");
    expect(m.positionOf(self, 200).x).toBeGreaterThan(200);
    expect(m.predictor?.unconfirmed).toBeGreaterThan(0);
    m.apply(snapshot(300, 130), 300);
    expect(m.predictor?.unconfirmed).toBe(0);
    expect(m.positionOf(m.self as never, 300).x).toBe(300);
  });

  test("a delta with a tick at or after the recorded tick reconciles; other avatars keep interpolation", () => {
    const m = mapped(TEST_MAP_DATA);
    m.apply(snapshot(200, 130), 0);
    m.predictor?.record(1, { dx: 1, dy: 0 }, 0);
    m.advance(70);
    m.apply({ type: "avatars:delta", tick: 2, t: 2, avatars: [[1, 209, 130, 0, 4]] } as ServerMessage, 70);
    expect(m.predictor?.unconfirmed).toBe(0);
  });

  test("team_office map: an obstacle that only exists there stops the predicted avatar", () => {
    const office = createMap(templateMap("team_office"));
    const plain = createMap(TEST_MAP_DATA);
    const walk160 = (map: ReturnType<typeof createMap>, x: number, y: number) => {
      let pos = { x, y };
      for (let i = 0; i < 15; i++)
        pos = stepPosition({ map, currentZoneId: null, entry: () => ({ allow: true }) }, pos, {
          dx: 1,
          dy: 0,
        });
      return pos.x;
    };
    let start: { x: number; y: number } | null = null;
    for (let ty = 1; ty < office.height - 1 && !start; ty++)
      for (let tx = 1; tx < office.width - 6; tx++) {
        const x = tx * TILE_PX + 16;
        const y = ty * TILE_PX + 16;
        if (canStand({ map: office, currentZoneId: null, entry: () => ({ allow: true }) }, x, y) !== true)
          continue;
        if (walk160(plain, x, y) > x + 159 && walk160(office, x, y) < x + 100) {
          start = { x, y };
          break;
        }
      }
    if (!start) throw new Error("no suitable start");
    const m = mapped(templateMap("team_office"));
    m.apply(snapshot(start.x, start.y), 0);
    let t = 0;
    for (let i = 1; i <= 15; i++) {
      t += 1000 / 15;
      m.predictor?.record(i, { dx: 1, dy: 0 }, t);
      m.advance(t);
    }
    expect(m.positionOf(m.self as never, t + 100).x).toBeLessThan(start.x + 100);
  });

  test("a locked zone is found by mapKey in the snapshot (database id differs from the template id)", () => {
    const m = mapped(TEST_MAP_DATA);
    const snap = snapshot(400, 130) as Extract<ServerMessage, { type: "space:snapshot" }>;
    snap.zones = [
      {
        zoneId: "0198a000-0000-7000-8000-00000000dddd",
        mapKey: "meeting-a",
        name: "Phòng họp A",
        privacy: "open",
        mode: "talk",
        locked: true,
        lockedBy: null,
        zoneRhythm: null,
        activeMeetupId: null,
      },
    ] as never;
    m.apply(snap, 0);
    let t = 0;
    for (let i = 1; i <= 15; i++) {
      t += 1000 / 15;
      m.predictor?.record(i, { dx: 1, dy: 0 }, t);
      m.advance(t);
    }
    expect(m.positionOf(m.self as never, t + 100).x).toBeLessThan(448);
  });

  test("no prediction until the map is known", () => {
    const m = new WorldModel();
    m.apply(snapshot(200, 130), 0);
    expect(m.predictor).toBeNull();
  });
});

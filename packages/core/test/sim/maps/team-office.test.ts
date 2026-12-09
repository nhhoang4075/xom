import { describe, expect, test } from "bun:test";
import {
  type Box,
  createMap,
  HITBOX_H,
  HITBOX_W,
  pointInShape,
  type SimMap,
  TEST_MAP_DATA,
  TILE_PX,
  templateMap,
} from "#src/sim/index.ts";
import { buildTeamOfficeMap } from "#src/sim/maps/team-office.ts";

const designDir = `${import.meta.dir}/../../../../../design`;
const layout = await Bun.file(`${designDir}/world-layout.team_office.compact.json`).json();
const exported = await Bun.file(`${designDir}/collision-export.team_office.json`).json();

const foot = (x: number, y: number): Box => ({
  left: x - HITBOX_W / 2,
  right: x + HITBOX_W / 2,
  top: y - HITBOX_H,
  bottom: y,
});

function canStand(map: SimMap, x: number, y: number): boolean {
  const b = foot(x, y);
  for (let ty = Math.floor(b.top / TILE_PX); ty <= Math.floor((b.bottom - 1e-6) / TILE_PX); ty++)
    for (let tx = Math.floor(b.left / TILE_PX); tx <= Math.floor((b.right - 1e-6) / TILE_PX); tx++)
      if (map.isBlockedTile(tx, ty)) return false;
  return !map.overlapsObstacle(b);
}

const data = buildTeamOfficeMap();

describe("team_office map", () => {
  test("size 60 x 35 and layout lists", () => {
    expect(layout.size).toEqual([60, 35]);
    expect(data.width).toBe(60);
    expect(data.height).toBe(35);
    expect(data.rows).toHaveLength(35);
    expect(data.zones.map((z) => z.mapKey)).toEqual(layout.zones.map((z: { key: string }) => z.key.slice(5)));
    expect(data.areas.map((a) => a.areaKey)).toEqual(["garden", "event-hall"]);
    expect(data.areas.every((a) => !a.unlocked)).toBe(true);
    expect(data.spawns).toEqual(layout.spawns.map((s: { x: number; y: number }) => ({ tx: s.x, ty: s.y })));
    expect(() => createMap(data)).not.toThrow();
  });

  test("every spawn is standable", () => {
    const map = createMap(buildTeamOfficeMap());
    for (const s of map.spawns) expect(canStand(map, s.tx * TILE_PX + 16, s.ty * TILE_PX + 16)).toBe(true);
  });

  test("hitbox in the design is 26 x 14", () => {
    expect(exported.hitbox.w).toBe(HITBOX_W);
    expect(exported.hitbox.h).toBe(HITBOX_H);
  });

  test("templateMap: team_office gets the real map, other keys the test map", () => {
    expect(templateMap("team_office").mapKey).toBe("team_office");
    expect(templateMap("team_office").width).toBe(60);
    expect(templateMap("anything_else").mapKey).toBe(TEST_MAP_DATA.mapKey);
  });
});

describe("doors (item_76 at (192, 480), door:meeting-a)", () => {
  test("closed door blocks the foot box", () => {
    const map = createMap(buildTeamOfficeMap());
    expect(map.doors.map((d) => d.doorKey).sort()).toEqual(
      [
        "door:entrance",
        "door:event-hall",
        "door:focus",
        "door:meeting-a",
        "door:meeting-b",
        "door:pantry",
      ].sort(),
    );
    expect(map.isDoorOpen("door:meeting-a")).toBe(false);
    expect(map.overlapsObstacle(foot(224, 470))).toBe(true);
  });

  test("open door lets the avatar through the middle but posts still block", () => {
    const map = createMap(buildTeamOfficeMap());
    expect(map.setDoorOpen("door:meeting-a", true)).toBe(true);
    expect(map.overlapsObstacle(foot(224, 470))).toBe(false);
    expect(map.overlapsObstacle(foot(200, 470))).toBe(true);
    expect(map.overlapsObstacle(foot(224, 450))).toBe(false);
  });

  test("a foot point inside the interact circle opens the door, outside does not", () => {
    const map = createMap(buildTeamOfficeMap());
    const door = map.doors.find((d) => d.doorKey === "door:meeting-a");
    const circle = door?.triggers[0];
    expect(circle).toEqual({ type: "circle", x: 224, y: 450, r: 80 });
    if (!circle) throw new Error("no trigger");
    expect(pointInShape(circle, 224, 450 + 80)).toBe(true);
    expect(pointInShape(circle, 224, 450 + 81)).toBe(false);
  });

  test("the other two item_76 doors sit at their drawn positions", () => {
    const map = createMap(buildTeamOfficeMap());
    expect(map.overlapsObstacle(foot(640, 470))).toBe(true);
    map.setDoorOpen("door:meeting-b", true);
    expect(map.overlapsObstacle(foot(640, 470))).toBe(false);
    expect(map.overlapsObstacle(foot(288, 726))).toBe(true);
    map.setDoorOpen("door:pantry", true);
    expect(map.overlapsObstacle(foot(288, 726))).toBe(false);
  });
});

describe("walls and items", () => {
  test("wall_e7280ca5h48 cell (896, 32) blocks: rect x0 y-30 w32 h64 gives map y -2..62", () => {
    const map = createMap(buildTeamOfficeMap());
    expect(map.overlapsObstacle(foot(912, 50))).toBe(true);
  });

  test("a wall kind with a narrow collider (wall_5a1ff985h16 at (864, 32): x 18..32) blocks only its right part", () => {
    const map = createMap(buildTeamOfficeMap());
    expect(map.overlapsObstacle(foot(864 + 25, 50))).toBe(true);
    expect(map.overlapsObstacle(foot(864 + 3, 50))).toBe(false);
  });

  test("an undrawn decorative item (item_56 at (128, 768), no collider) does not block", () => {
    const item = exported.items.find((i: { key: string }) => i.key === "item_56");
    expect(item.colliders.default).toEqual([]);
    const map = createMap(buildTeamOfficeMap());
    expect(map.overlapsObstacle(foot(item.at.x + 8, item.at.y - 4))).toBe(false);
  });

  test("a drawn item blocks (item_12 at (96, 160))", () => {
    const item = exported.items.find((i: { key: string }) => i.key === "item_12");
    const shape = item.colliders.default[0];
    expect(shape.type).toBe("rect");
    const map = createMap(buildTeamOfficeMap());
    const cx = item.at.x + shape.x + shape.w / 2;
    const cy = item.at.y - (shape.y + shape.h / 2);
    expect(map.overlapsObstacle({ left: cx - 1, right: cx + 1, top: cy - 1, bottom: cy + 1 })).toBe(true);
  });
});

describe("reachability", () => {
  test("from the first spawn the avatar reaches deep inside every zone (areas unlocked, doors opened by proximity)", () => {
    const map = createMap(buildTeamOfficeMap());
    for (const a of map.areas) map.unlockArea(a.areaKey);
    const sync = (x: number, y: number) => {
      for (const d of map.doors)
        map.setDoorOpen(
          d.doorKey,
          d.triggers.some((t) => pointInShape(t, x, y)),
        );
    };
    const STEP = 8;
    const W = map.widthPx / STEP;
    const H = map.heightPx / STEP;
    const free = (gx: number, gy: number) => {
      const x = gx * STEP;
      const y = gy * STEP;
      sync(x, y);
      return canStand(map, x, y);
    };
    const s = map.spawns[0] as { tx: number; ty: number };
    const start: [number, number] = [
      Math.round((s.tx * TILE_PX + 16) / STEP),
      Math.round((s.ty * TILE_PX + 16) / STEP),
    ];
    const seen = new Set<number>([start[1] * W + start[0]]);
    const queue: [number, number][] = [start];
    for (let i = 0; i < queue.length; i++) {
      const [gx, gy] = queue[i] as [number, number];
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = gx + dx;
        const ny = gy + dy;
        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen.has(ny * W + nx)) continue;
        if (!free(nx, ny)) continue;
        seen.add(ny * W + nx);
        queue.push([nx, ny]);
      }
    }
    const unreachable = map.zones
      .filter((z) => {
        const first = (tile: number) => Math.ceil(((tile + 2) * TILE_PX) / STEP);
        const last = (tile: number) => Math.floor(((tile - 2) * TILE_PX) / STEP);
        const { tx, ty, tw, th } = z.rect;
        for (let gy = first(ty); gy <= last(ty + th); gy++)
          for (let gx = first(tx); gx <= last(tx + tw); gx++) if (seen.has(gy * W + gx)) return false;
        return true;
      })
      .map((z) => z.mapKey);
    expect(unreachable).toEqual([]);
  });
});

import { describe, expect, test } from "bun:test";
import {
  canStand,
  createMap,
  HITBOX_H,
  HITBOX_W,
  type SimMap,
  SLIP_PX,
  SPEED_PX_PER_S,
  stepPosition,
  syncDoors,
  TILE_PX,
} from "#src/sim/index.ts";
import { TEAM_OFFICE_DATA } from "#src/sim/maps/team-office.data.ts";
import { buildTeamOfficeMap } from "#src/sim/maps/team-office.ts";
import { loadDesignCollision } from "./design-collision.ts";

const { design, layout, exported } = await loadDesignCollision();

const GRID_OFFSET = 0.37;
const STEP_SLACK = Math.ceil(SPEED_PX_PER_S / 15);
const MAP_W = layout.size[0] * TILE_PX;
const MAP_H = layout.size[1] * TILE_PX;
const allow = () => ({ allow: true as const });

function openMap(unlockAreas: boolean): SimMap {
  const map = createMap(buildTeamOfficeMap());
  if (unlockAreas) for (const a of map.areas) map.unlockArea(a.areaKey);
  return map;
}

const ctxOf = (map: SimMap) => ({ map, currentZoneId: null, entry: allow });

type Pos = { x: number; y: number; elevation?: number };

function touchesStairs(map: SimMap, x: number, y: number): boolean {
  return map.stairs.some(
    (s) =>
      x - HITBOX_W / 2 < s.rect.x + s.rect.w &&
      x + HITBOX_W / 2 > s.rect.x &&
      y - HITBOX_H < s.rect.y + s.rect.h &&
      y > s.rect.y,
  );
}

function walk(map: SimMap, from: Pos, dx: number, dy: number, travelLimit = Number.POSITIVE_INFINITY): Pos {
  const ctx = ctxOf(map);
  let pos = { ...from };
  let still = 0;
  for (let t = 0; t < 120 && still < 6; t++) {
    syncDoors(map, [pos]);
    const r = stepPosition(ctx, pos, { dx, dy });
    still = r.moving ? 0 : still + 1;
    pos = { x: r.x, y: r.y };
    if (Math.max(Math.abs(pos.x - from.x), Math.abs(pos.y - from.y)) >= travelLimit) break;
  }
  return pos;
}

function mismatches(
  map: SimMap,
  forced: boolean | null,
  step: number,
  window?: { x0: number; y0: number; x1: number; y1: number },
): string[] {
  const out: string[] = [];
  const ctx = ctxOf(map);
  const x0 = window?.x0 ?? 0;
  const y0 = window?.y0 ?? 0;
  const x1 = window?.x1 ?? MAP_W;
  const y1 = window?.y1 ?? MAP_H;
  for (let y = y0; y <= y1; y += step)
    for (let x = x0; x <= x1; x += step) {
      const px = x + GRID_OFFSET;
      const py = y + GRID_OFFSET;
      if (touchesStairs(map, px, py)) continue;
      const expected = design.blocked(px, py, (key) =>
        forced === null ? design.opensDoor(key, px, py) : forced,
      );
      const actual = canStand(ctx, px, py) !== true;
      if (expected !== actual)
        out.push(
          `(${px}, ${py}) design ${expected ? "blocked" : "free"}, sim ${actual ? "blocked" : "free"}`,
        );
    }
  return out;
}

describe("team_office collision equals the design tool", () => {
  test("hitbox and speed in the design export are the ones the simulation uses", () => {
    expect(exported.hitbox.w).toBe(HITBOX_W);
    expect(exported.hitbox.h).toBe(HITBOX_H);
    expect(exported.hitbox.speed).toBe(SPEED_PX_PER_S);
  });

  test.each([false, true])(
    "every foot position on a 2 px grid is blocked exactly as in the design, all doors %p-open",
    (open) => {
      const map = openMap(true);
      for (const d of map.doors) map.setDoorOpen(d.doorKey, open);
      const bad = mismatches(map, open, 2);
      expect(bad.slice(0, 5)).toEqual([]);
      expect(bad).toHaveLength(0);
    },
  );

  test.each(layout.doors.map((d) => d.key))(
    "1 px grid around %s matches the design in both door states",
    (key) => {
      const d = layout.doors.find((x) => x.key === key);
      if (!d) throw new Error("unknown door");
      const window = {
        x0: Math.max(0, d.x * TILE_PX - 96),
        y0: Math.max(0, d.y * TILE_PX - 96),
        x1: Math.min(MAP_W, (d.x + d.w) * TILE_PX + 96),
        y1: Math.min(MAP_H, (d.y + d.h) * TILE_PX + 96),
      };
      for (const open of [false, true]) {
        const map = openMap(true);
        for (const door of map.doors) map.setDoorOpen(door.doorKey, open);
        expect(mismatches(map, open, 1, window)).toEqual([]);
      }
    },
  );

  test("a door opens where the design's interact area contains the foot point, and not elsewhere", () => {
    const map = openMap(true);
    const bad: string[] = [];
    for (let y = 0; y <= MAP_H; y += 3)
      for (let x = 0; x <= MAP_W; x += 3) {
        const px = x + GRID_OFFSET;
        const py = y + GRID_OFFSET;
        syncDoors(map, [{ x: px, y: py }]);
        for (const key of design.doors) {
          const expected = design.opensDoor(key, px, py);
          if (map.isDoorOpen(key) === expected) continue;
          const steady = [
            [-0.25, 0],
            [0.25, 0],
            [0, -0.25],
            [0, 0.25],
          ].every(([ox, oy]) => design.opensDoor(key, px + (ox as number), py + (oy as number)) === expected);
          if (steady) bad.push(`${key} at (${px}, ${py})`);
        }
      }
    expect(bad.slice(0, 5)).toEqual([]);
  }, 30000);

  test("a random walk at full speed never ends a tick inside anything the design blocks", () => {
    const map = openMap(true);
    const ctx = ctxOf(map);
    let seed = 7;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const spawn = map.spawns[0] as { tx: number; ty: number };
    let pos: Pos = { x: spawn.tx * TILE_PX + 16, y: (spawn.ty + 1) * TILE_PX - 1 };
    const bad: string[] = [];
    let dx = 0;
    let dy = 0;
    for (let tick = 0; tick < 30000; tick++) {
      if (tick % 12 === 0) {
        dx = Math.floor(rnd() * 3) - 1;
        dy = Math.floor(rnd() * 3) - 1;
      }
      const before = pos;
      syncDoors(map, [before]);
      const r = stepPosition(ctx, before, { dx, dy });
      pos = { x: r.x, y: r.y, elevation: r.elevation };
      if (
        pos.elevation === 0 &&
        !touchesStairs(map, pos.x, pos.y) &&
        design.blocked(pos.x, pos.y, (key) => design.opensDoor(key, before.x, before.y), 0.01)
      )
        bad.push(`tick ${tick}: (${pos.x.toFixed(2)}, ${pos.y.toFixed(2)})`);
    }
    expect(bad.slice(0, 5)).toEqual([]);
  });
});

interface Crossing {
  doorKey: string;
  axis: "x" | "y";
  lateral: number;
  lateralRun: [number, number];
  fromFar: number;
  fromNear: number;
  reach: number;
  full: boolean;
}

function crossing(doorKey: string): Crossing {
  const d = layout.doors.find((x) => x.key === doorKey);
  if (!d) throw new Error(`no door ${doorKey}`);
  const axis: "x" | "y" = d.w >= d.h ? "y" : "x";
  const lo = (axis === "y" ? d.y : d.x) * TILE_PX - 80;
  const hi = ((axis === "y" ? d.y + d.h : d.x + d.w) as number) * TILE_PX + 80;
  const spanLo = (axis === "y" ? d.x : d.y) * TILE_PX;
  const spanHi = (axis === "y" ? d.x + d.w : d.y + d.h) * TILE_PX + (axis === "x" ? 30 : 0);
  const at = (along: number, lateral: number): Pos =>
    axis === "y" ? { x: lateral, y: along } : { x: along, y: lateral };
  const blockedAt = (p: Pos) => design.blockedNearDoors(p.x, p.y);
  const travelled = (lateral: number): number => {
    let along = hi;
    while (along > lo && !blockedAt(at(along - 1, lateral))) along -= 1;
    return hi - along;
  };
  let best = -1;
  const lengths = new Map<number, number>();
  for (let lat = spanLo; lat <= spanHi; lat++) {
    if (blockedAt(at(hi, lat))) continue;
    const len = travelled(lat);
    lengths.set(lat, len);
    best = Math.max(best, len);
  }
  const winners = [...lengths].filter(([, len]) => len === best).map(([lat]) => lat);
  const first = winners[0] as number;
  let last = first;
  while (winners.includes(last + 1)) last += 1;
  const lateral = Math.round((first + last) / 2);
  return {
    doorKey,
    axis,
    lateral,
    lateralRun: [first, last],
    fromFar: hi,
    fromNear: lo,
    reach: best,
    full: best >= hi - lo,
  };
}

describe("doors can be walked through (areas unlocked)", () => {
  const unlockedDoors = layout.doors.map((d) => d.key);

  test.each(unlockedDoors)("%s: the avatar goes as far as the design allows, in both directions", (key) => {
    const c = crossing(key);
    const map = openMap(true);
    const dir = c.axis === "y" ? { dx: 0, dy: -1 } : { dx: -1, dy: 0 };
    const start = c.axis === "y" ? { x: c.lateral, y: c.fromFar } : { x: c.fromFar, y: c.lateral };
    const end = walk(map, start, dir.dx, dir.dy, c.reach);
    const travelledPx = c.axis === "y" ? start.y - end.y : start.x - end.x;
    expect(travelledPx).toBeGreaterThanOrEqual(c.reach - 1.5);
    expect(travelledPx).toBeLessThanOrEqual(c.reach + STEP_SLACK);
    if (!c.full) return;
    const back = walk(openMap(true), end, -dir.dx, -dir.dy, c.reach);
    const returnedPx = c.axis === "y" ? back.y - end.y : back.x - end.x;
    expect(returnedPx).toBeGreaterThanOrEqual(c.reach - 1.5);
  });

  test("every door except the entrance has a passage the design lets through end to end", () => {
    const blocked = unlockedDoors.filter((k) => k !== "door:entrance" && !crossing(k).full);
    expect(blocked).toEqual([]);
  });

  test("the entrance can be entered up to its doorway row", () => {
    const c = crossing("door:entrance");
    const map = openMap(true);
    const end = walk(map, { x: c.lateral, y: c.fromFar }, 0, -1);
    const d = layout.doors.find((x) => x.key === "door:entrance");
    if (!d) throw new Error("no entrance");
    expect(end.y).toBeLessThanOrEqual((d.y + d.h) * TILE_PX);
    expect(end.y).toBeGreaterThanOrEqual(d.y * TILE_PX + HITBOX_H);
  });

  const gapDoors = unlockedDoors.filter((k) => k !== "door:entrance" && crossing(k).full);

  test.each(gapDoors)(
    "%s: a foot box overlapping a frame by up to the slip limit slips through, one far off does not",
    (key) => {
      const c = crossing(key);
      const dir = c.axis === "y" ? { dx: 0, dy: -1 } : { dx: -1, dy: 0 };
      const results: string[] = [];
      for (const [edge, sign] of [
        [c.lateralRun[0], -1],
        [c.lateralRun[1], 1],
      ] as const)
        for (const k of [1, SLIP_PX, 2 * HITBOX_H]) {
          const lateral = edge + sign * k;
          const start = c.axis === "y" ? { x: lateral, y: c.fromFar } : { x: c.fromFar, y: lateral };
          const end = walk(openMap(true), start, dir.dx, dir.dy, c.reach);
          const travelledPx = c.axis === "y" ? start.y - end.y : start.x - end.x;
          results.push(`${sign < 0 ? "-" : "+"}${k}:${travelledPx >= c.reach - 1.5 ? "passes" : "stuck"}`);
        }
      expect(results.join(" ")).toBe(
        `-1:passes -${SLIP_PX}:passes -${2 * HITBOX_H}:stuck +1:passes +${SLIP_PX}:passes +${2 * HITBOX_H}:stuck`,
      );
    },
  );
});

describe("locked areas (spec/12 §4.6) and zone gating", () => {
  test("gates cover the door tiles and the open tile next to them in the wall line", () => {
    expect(layout.areas.map((a) => ({ key: a.key, tx: a.gate.x, ty: a.gate.y, th: a.gate.h }))).toEqual([
      { key: "area:garden", tx: 41, ty: 18, th: 2 },
      { key: "area:event-hall", tx: 43, ty: 13, th: 2 },
    ]);
    expect(TEAM_OFFICE_DATA.areas.map((a) => [a.areaKey, a.gates[0]?.ty, a.gates[0]?.th])).toEqual([
      ["garden", 18, 3],
      ["event-hall", 13, 3],
    ]);
  });

  test.each(layout.areas.map((a) => a.key))("%s: its gate and its inside are walls until unlocked", (key) => {
    const area = layout.areas.find((a) => a.key === key);
    if (!area) throw new Error("no area");
    const doorKey = layout.doors.find(
      (d) =>
        d.x >= area.gate.x &&
        d.y >= area.gate.y &&
        d.x + d.w <= area.gate.x + area.gate.w &&
        d.y + d.h <= area.gate.y + area.gate.h,
    )?.key;
    expect(doorKey).toBeDefined();
    const c = crossing(doorKey as string);
    expect(c.axis).toBe("x");
    const insideTx = Math.floor(c.fromNear / TILE_PX);
    expect(insideTx < area.bounds.x || insideTx >= area.bounds.x + area.bounds.w).toBe(true);
    const start = { x: c.fromNear, y: c.lateral };
    const locked = walk(openMap(false), start, 1, 0);
    const gateLeft = area.gate.x * TILE_PX;
    expect(locked.x).toBeLessThanOrEqual(gateLeft - HITBOX_W / 2 + 1e-6);
    expect(locked.x).toBeGreaterThanOrEqual(gateLeft - HITBOX_W / 2 - 1.5);
    const unlocked = walk(openMap(true), start, 1, 0, c.reach);
    expect(unlocked.x - start.x).toBeGreaterThanOrEqual(c.reach - 1.5);
  });
});

interface Reach {
  cells: Set<number>;
  w: number;
  step: number;
  at: (x: number, y: number) => boolean;
}

function flood(map: SimMap, from: Pos, step: number): Reach {
  const ctx = ctxOf(map);
  const w = Math.floor(MAP_W / step) + 1;
  const h = Math.floor(MAP_H / step) + 1;
  const cells = new Set<number>();
  const start = Math.round(from.y / step) * w + Math.round(from.x / step);
  const queue = [start];
  cells.add(start);
  for (let i = 0; i < queue.length; i++) {
    const p = queue[i] as number;
    const gx = p % w;
    const gy = Math.floor(p / w);
    syncDoors(map, [{ x: gx * step, y: gy * step }]);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = gx + dx;
      const ny = gy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      if (cells.has(n) || canStand(ctx, nx * step, ny * step) !== true) continue;
      cells.add(n);
      queue.push(n);
    }
  }
  return { cells, w, step, at: (x, y) => cells.has(Math.round(y / step) * w + Math.round(x / step)) };
}

function reaches(r: Reach, x0: number, y0: number, x1: number, y1: number): boolean {
  for (let y = y0; y <= y1; y += r.step) for (let x = x0; x <= x1; x += r.step) if (r.at(x, y)) return true;
  return false;
}

const spawnPos = (map: SimMap): Pos => {
  const s = map.spawns[0] as { tx: number; ty: number };
  return { x: s.tx * TILE_PX + 16, y: (s.ty + 1) * TILE_PX - 1 };
};

describe("reachability from the spawn (spec/12 §4.7)", () => {
  test("with every area open, every door can be stood in", () => {
    const map = openMap(true);
    const r = flood(map, spawnPos(map), 4);
    const missing = layout.doors
      .filter(
        (d) =>
          !reaches(r, d.x * TILE_PX, d.y * TILE_PX + HITBOX_H, (d.x + d.w) * TILE_PX, (d.y + d.h) * TILE_PX),
      )
      .map((d) => d.key);
    expect(missing).toEqual([]);
  });

  test("with no area open, every door outside a locked area can be stood in and the two gates cannot", () => {
    const map = openMap(false);
    const r = flood(map, spawnPos(map), 4);
    const gates = new Set(layout.areas.map((a) => `${a.gate.x},${a.gate.y}`));
    const standable = layout.doors.filter((d) =>
      reaches(r, d.x * TILE_PX, d.y * TILE_PX + HITBOX_H, (d.x + d.w) * TILE_PX, (d.y + d.h) * TILE_PX),
    );
    expect(standable.map((d) => d.key).sort()).toEqual(
      layout.doors
        .filter((d) => !gates.has(`${d.x},${d.y}`))
        .map((d) => d.key)
        .sort(),
    );
  });

  test("with no area open, no foot position is inside a locked area or its gate", () => {
    const map = openMap(false);
    const r = flood(map, spawnPos(map), 4);
    for (const a of layout.areas) {
      const inside = (rect: { x: number; y: number; w: number; h: number }) =>
        reaches(
          r,
          rect.x * TILE_PX + 14,
          rect.y * TILE_PX + HITBOX_H,
          (rect.x + rect.w) * TILE_PX - 14,
          (rect.y + rect.h) * TILE_PX,
        );
      expect(inside(a.bounds)).toBe(false);
      expect(inside(a.gate)).toBe(false);
    }
  });

  test("deep inside every zone can be reached from the spawn and the spawn from there (areas open)", () => {
    for (const z of layout.zones) {
      const map = openMap(true);
      const inner = {
        x0: (z.x + 2) * TILE_PX,
        y0: (z.y + 2) * TILE_PX,
        x1: (z.x + z.w - 2) * TILE_PX,
        y1: (z.y + z.h - 2) * TILE_PX,
      };
      const out = flood(map, spawnPos(map), 4);
      expect(reaches(out, inner.x0, inner.y0, inner.x1, inner.y1)).toBe(true);
      const anchor = { x: 0, y: 0 };
      for (let y = inner.y0; y <= inner.y1 && anchor.x === 0; y += 4)
        for (let x = inner.x0; x <= inner.x1; x += 4)
          if (out.at(x, y)) {
            anchor.x = x;
            anchor.y = y;
            break;
          }
      const back = flood(openMap(true), anchor, 4);
      const s = spawnPos(map);
      expect(back.at(Math.round(s.x / 4) * 4, Math.round(s.y / 4) * 4)).toBe(true);
    }
  });

  test("the event room is not a trap: from inside it the avatar walks out to the middle space", () => {
    const hall = layout.zones.find((z) => z.key === "zone:event-hall");
    if (!hall) throw new Error("no event hall");
    const inside = { x: (hall.x + 2) * TILE_PX, y: (hall.y + hall.h - 2) * TILE_PX };
    const map = openMap(true);
    const r = flood(map, inside, 4);
    const lobby = { x: 34 * TILE_PX, y: 8 * TILE_PX };
    expect(r.at(lobby.x, lobby.y)).toBe(true);
  });
});

function sealedFromLobby(zoneKey: string): boolean {
  const z = layout.zones.find((q) => q.key === zoneKey);
  if (!z) throw new Error("no zone");
  const map = openMap(true);
  const ctx = ctxOf(map);
  const step = 4;
  const w = Math.floor(MAP_W / step) + 1;
  const h = Math.floor(MAP_H / step) + 1;
  const seen = new Set<number>();
  const start = spawnPos(map);
  const q = [Math.round(start.y / step) * w + Math.round(start.x / step)];
  seen.add(q[0] as number);
  for (let i = 0; i < q.length; i++) {
    const p = q[i] as number;
    const gx = p % w;
    const gy = Math.floor(p / w);
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = gx + dx;
      const ny = gy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const n = ny * w + nx;
      if (seen.has(n) || canStand(ctx, nx * step, ny * step) !== true) continue;
      seen.add(n);
      q.push(n);
    }
  }
  for (let y = z.y * TILE_PX + HITBOX_H; y <= (z.y + z.h) * TILE_PX; y += step)
    for (let x = z.x * TILE_PX + 14; x <= (z.x + z.w) * TILE_PX - 14; x += step)
      if (seen.has(Math.round(y / step) * w + Math.round(x / step))) return false;
  return true;
}

describe("closed doors keep rooms sealed", () => {
  test.each(["zone:meeting-a", "zone:meeting-b"])(
    "%s cannot be reached from the lobby while its door stays closed",
    (zoneKey) => {
      expect(sealedFromLobby(zoneKey)).toBe(true);
    },
  );

  test("zone:event-hall cannot be reached while its door stays closed", () => {
    expect(sealedFromLobby("zone:event-hall")).toBe(true);
  });
});

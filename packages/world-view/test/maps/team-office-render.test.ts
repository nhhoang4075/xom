import { describe, expect, test } from "bun:test";
import type { TeamOfficeItemsExport } from "#src/maps/build-team-office-items.ts";
import {
  buildTeamOfficeRender,
  type TeamOfficeCollision,
  type TeamOfficeLayout,
} from "#src/maps/build-team-office-render.ts";
import { formatRenderMap } from "#src/maps/format-render-map.ts";
import { EMPTY_TILE, type TileGrid } from "#src/maps/render-map.ts";

const designDir = `${import.meta.dir}/../../../../design`;
const layout = (await Bun.file(
  `${designDir}/world-layout.team_office.compact.json`,
).json()) as TeamOfficeLayout;
const collision = (await Bun.file(`${designDir}/collision.team_office.json`).json()) as TeamOfficeCollision;
const exported = (await Bun.file(
  `${designDir}/collision-export.team_office.json`,
).json()) as TeamOfficeItemsExport;
const committed = await Bun.file(`${import.meta.dir}/../../src/maps/team-office.render.json`).text();

const map = buildTeamOfficeRender(layout, collision, exported);
const [W, H] = layout.size;
const inVoid = (x: number, y: number) =>
  layout.void.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);

describe("team_office render map", () => {
  test("committed team-office.render.json is what maps:build writes from the design files", () => {
    expect(committed).toBe(formatRenderMap(map));
  });

  test("size is the layout size (60 x 35)", () => {
    expect([map.width, map.height]).toEqual([W, H]);
    expect([W, H]).toEqual([60, 35]);
  });

  const pad = 2;
  const cellOf = (g: TileGrid, x: number, y: number) => g.rows[y + pad]?.[x + pad];
  const grids = { floor: map.floor, shadows: map.floorShadows, walls: map.walls };
  const isWall = (x: number, y: number) => layout.walls[y]?.[x] === "#";
  const faced = (x: number, y: number) => isWall(x, y) && y + 1 < H && !isWall(x, y + 1);

  test("every grid covers the map plus a margin of 2 tiles and only uses existing tiles", () => {
    expect(map.pad).toBe(pad);
    for (const g of Object.values(grids)) {
      expect(g.rows).toHaveLength(H + 2 * pad);
      for (const row of g.rows) {
        expect(row).toHaveLength(W + 2 * pad);
        for (const i of row) expect(i === EMPTY_TILE || (i >= 0 && i < g.tiles.length)).toBe(true);
      }
    }
  });

  test("floor has a tile in every cell that is neither wall nor outside the building, and none in the margin", () => {
    for (let y = -pad; y < H + pad; y++)
      for (let x = -pad; x < W + pad; x++) {
        const inside = x >= 0 && y >= 0 && x < W && y < H;
        expect(cellOf(map.floor, x, y) !== EMPTY_TILE).toBe(inside && !isWall(x, y) && !inVoid(x, y));
      }
  });

  test("entrance door cells use the entrance floor tile (column 1, row 5 of the floor sheet)", () => {
    const door = layout.doors.find((d) => d.key === "door:entrance");
    expect(door).toBeDefined();
    if (!door) return;
    for (let x = door.x; x < door.x + door.w; x++)
      for (let y = door.y; y <= door.y + 1; y++) {
        const tile = map.floor.tiles[cellOf(map.floor, x, y) as number];
        expect(tile?.ops).toEqual([["blit", "floors", 1 * 16, 5 * 16, 16, 16, 0, 0, 16, 16]]);
        expect(cellOf(map.floorShadows, x, y)).toBe(EMPTY_TILE);
      }
  });

  test("every wall cell has a wall tile, and so does the body row under each faced wall", () => {
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (!isWall(x, y)) continue;
        expect(cellOf(map.walls, x, y)).not.toBe(EMPTY_TILE);
        if (faced(x, y)) expect(cellOf(map.walls, x, y + 1)).not.toBe(EMPTY_TILE);
      }
  });

  test("tall wall runs stack one extra tile above each faced wall cell", () => {
    for (const run of layout.tallWalls)
      for (let x = run.x; x < run.x + run.w; x++)
        if (faced(x, run.y)) expect(cellOf(map.walls, x, run.y - run.extra)).not.toBe(EMPTY_TILE);
  });

  test("wall tiles are distinct, all used, and drawn inside their 16 x 16 cell", () => {
    const recipes = map.walls.tiles.map((t) => JSON.stringify(t.ops));
    expect(new Set(recipes).size).toBe(recipes.length);
    const used = new Set(map.walls.rows.flat());
    map.walls.tiles.forEach((t, i) => {
      expect(used.has(i)).toBe(true);
      for (const op of t.ops) {
        const [x, y, w, h] = op[0] === "blit" ? [op[6], op[7], op[8], op[9]] : [op[2], op[3], op[4], op[5]];
        expect(x).toBeGreaterThanOrEqual(0);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(x + w).toBeLessThanOrEqual(16);
        expect(y + h).toBeLessThanOrEqual(16);
      }
    });
  });

  test("zones, areas and spawns come from the layout", () => {
    expect(map.zones.map((z) => z.mapKey)).toEqual(layout.zones.map((z) => z.key.replace("zone:", "")));
    layout.zones.forEach((z, i) => {
      expect(map.zones[i] as unknown).toEqual({
        mapKey: z.key.replace("zone:", ""),
        name: z.title,
        mode: z.mode,
        privacy: z.privacy,
        rect: { tx: z.x, ty: z.y, tw: z.w, th: z.h },
      });
    });
    expect(map.areas.map((a) => a.areaKey)).toEqual(layout.areas.map((a) => a.key.replace("area:", "")));
    expect(map.spawns).toEqual(layout.spawns.map((s) => ({ tx: s.x, ty: s.y })));
  });

  test("hitbox is the drawn collision hitbox (28 x 14)", () => {
    expect(map.hitbox).toEqual({ w: collision.hitbox.w, h: collision.hitbox.h });
    expect(map.hitbox).toEqual({ w: 28, h: 14 });
  });
});

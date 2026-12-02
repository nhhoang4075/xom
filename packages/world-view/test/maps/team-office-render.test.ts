import { describe, expect, test } from "bun:test";
import {
  buildTeamOfficeRender,
  type TeamOfficeCollision,
  type TeamOfficeLayout,
} from "#src/maps/build-team-office-render.ts";
import { formatRenderMap } from "#src/maps/format-render-map.ts";
import { PALETTE_CHARS } from "#src/maps/render-map.ts";

// Expected values are read from the owner's design files (the source), not from the generated render.json.
const designDir = `${import.meta.dir}/../../../../design`;
const layout = (await Bun.file(
  `${designDir}/world-layout.team_office.compact.json`,
).json()) as TeamOfficeLayout;
const collision = (await Bun.file(`${designDir}/collision.team_office.json`).json()) as TeamOfficeCollision;
const committed = await Bun.file(`${import.meta.dir}/../../src/maps/team-office.render.json`).text();

const map = buildTeamOfficeRender(layout, collision);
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

  test("floor has a tile in every cell that is neither wall nor outside the building", () => {
    expect(map.floor.rows).toHaveLength(H);
    for (let y = 0; y < H; y++) {
      expect(map.floor.rows[y]).toHaveLength(W);
      for (let x = 0; x < W; x++) {
        const solid = layout.walls[y]?.[x] === "#";
        const filled = map.floor.rows[y]?.[x] !== ".";
        expect(filled).toBe(!solid && !inVoid(x, y));
      }
    }
  });

  test("every palette index used by a row exists", () => {
    for (const layer of [map.floor, map.floorShadows])
      for (const row of layer.rows)
        for (const ch of row) if (ch !== ".") expect(layer.palette[PALETTE_CHARS.indexOf(ch)]).toBeDefined();
  });

  test("entrance door cells use the entrance floor tile (column 1, row 5)", () => {
    const door = layout.doors.find((d) => d.key === "door:entrance");
    expect(door).toBeDefined();
    if (!door) return;
    for (let x = door.x; x < door.x + door.w; x++)
      for (let y = door.y; y <= door.y + 1; y++) {
        const pick = map.floor.palette[PALETTE_CHARS.indexOf(map.floor.rows[y]?.[x] ?? ".")];
        expect([pick?.[0], pick?.[1]]).toEqual([1, 5]);
      }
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

  test("tall wall runs draw their cap above their row (one tile higher than the run)", () => {
    const run = layout.tallWalls[0];
    expect(run).toBeDefined();
    if (!run) return;
    const capY = (run.y - run.extra) * 16;
    const caps = map.walls.filter(
      (op) => op[0] === "blit" && op[1] === "walls" && op[7] === capY && op[8] === 16,
    );
    expect(caps.length).toBeGreaterThan(0);
  });

  test("wall ops stay inside the padded map", () => {
    for (const op of map.walls) {
      const [x, y] = op[0] === "blit" ? [op[6], op[7]] : [op[2], op[3]];
      expect(x).toBeGreaterThanOrEqual(-map.pad * 16);
      expect(y).toBeGreaterThanOrEqual(-map.pad * 16);
      expect(x).toBeLessThan((W + map.pad) * 16);
      expect(y).toBeLessThan((H + map.pad) * 16);
    }
  });
});

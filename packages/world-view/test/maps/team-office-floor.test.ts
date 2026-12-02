import { describe, expect, test } from "bun:test";
import type { TeamOfficeItemsExport } from "#src/maps/build-team-office-items.ts";
import {
  buildTeamOfficeRender,
  type TeamOfficeCollision,
  type TeamOfficeLayout,
} from "#src/maps/build-team-office-render.ts";
import { EMPTY_TILE, ART_TILE_PX as T } from "#src/maps/render-map.ts";

const designDir = `${import.meta.dir}/../../../../design`;
const layout = (await Bun.file(
  `${designDir}/world-layout.team_office.compact.json`,
).json()) as TeamOfficeLayout;
const collision = (await Bun.file(`${designDir}/collision.team_office.json`).json()) as TeamOfficeCollision;
const exported = (await Bun.file(
  `${designDir}/collision-export.team_office.json`,
).json()) as TeamOfficeItemsExport;
const designPage = await Bun.file(`${designDir}/world-team-office.html`).text();

type SheetCell = readonly [number, number];

function designFloorOracle(): (x: number, y: number) => SheetCell {
  const start = designPage.indexOf("const FLOOR = [");
  const floorAtLine = designPage.indexOf("const floorAt =");
  if (start < 0 || floorAtLine < start) throw new Error("design page floor code not found");
  const end = designPage.indexOf("\n", floorAtLine);
  const code = designPage.slice(start, end);
  return new Function("L", `${code}\nreturn floorAt;`)(layout) as (x: number, y: number) => SheetCell;
}

function designEntranceFloor(): SheetCell {
  const match = /const ENTRANCE_FLOOR = \[(\d+), (\d+)\]/.exec(designPage);
  if (!match) throw new Error("design page entrance floor not found");
  return [Number(match[1]), Number(match[2])];
}

const map = buildTeamOfficeRender(layout, collision, exported);
const [W, H] = layout.size;
const pad = map.pad;
const floorAt = designFloorOracle();
const entranceFloor = designEntranceFloor();
const isWall = (x: number, y: number) => layout.walls[y]?.[x] === "#";
const inVoid = (x: number, y: number) =>
  layout.void.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);
const inEntrance = (x: number, y: number) =>
  layout.doors.some(
    (d) => d.key === "door:entrance" && x >= d.x && x < d.x + d.w && y >= d.y && y <= d.y + 1,
  );

function sheetCellOf(x: number, y: number): SheetCell | undefined {
  const index = map.floor.rows[y + pad]?.[x + pad];
  if (index === undefined || index === EMPTY_TILE) return undefined;
  const op = map.floor.tiles[index]?.ops[0];
  if (op?.[0] !== "blit" || op[1] !== "floors") return undefined;
  return [op[2] / T, op[3] / T];
}

describe("team_office floor tiles against the design page", () => {
  test("every floor cell uses the sheet cell the design page draws", () => {
    const wrong: string[] = [];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (isWall(x, y) || inVoid(x, y)) continue;
        const expected = inEntrance(x, y) ? entranceFloor : floorAt(x, y);
        const actual = sheetCellOf(x, y);
        if (actual?.[0] !== expected[0] || actual?.[1] !== expected[1])
          wrong.push(`${x},${y} expected ${expected} got ${actual}`);
      }
    expect(wrong).toEqual([]);
  });

  test("the event hall zone takes the floor of its area", () => {
    const zone = layout.zones.find((z) => z.key === "zone:event-hall");
    expect(zone).toBeDefined();
    const [col, row] = floorAt((zone?.x ?? 0) + 1, (zone?.y ?? 0) + 1);
    expect([col, row]).toEqual([13, 11]);
    expect(sheetCellOf((zone?.x ?? 0) + 1, (zone?.y ?? 0) + 1)).toEqual([13, 11]);
  });
});

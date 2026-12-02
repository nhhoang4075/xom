import { describe, expect, test } from "bun:test";
import type { TeamOfficeExport, TeamOfficeLayout } from "#src/maps/build-team-office-render.ts";
import { EMPTY_TILE, type RenderMap } from "#src/maps/render-map.ts";
import teamOffice from "#src/maps/team-office.render.json" with { type: "json" };
import { itemDepth, wallTileDepth, worldDepth } from "#src/scene/depth.ts";

const designDir = `${import.meta.dir}/../../../../design`;
const layout = (await Bun.file(
  `${designDir}/world-layout.team_office.compact.json`,
).json()) as TeamOfficeLayout;
const exported = (await Bun.file(
  `${designDir}/collision-export.team_office.json`,
).json()) as TeamOfficeExport;
const map = teamOffice as unknown as RenderMap;
const pad = map.pad;
const isWall = (x: number, y: number) => layout.walls[y]?.[x] === "#";
const faced = (x: number, y: number) => isWall(x, y) && y + 1 < map.height && !isWall(x, y + 1);
const lineAt = (tx: number, ty: number) => map.walls.sortY[ty + pad]?.[tx + pad];
const tileAt = (tx: number, ty: number) => map.walls.rows[ty + pad]?.[tx + pad];

type WallKindWithColliders = (typeof exported.walls)[number] & { colliders: { default: unknown[] } };

const exportedCells = exported.walls.flatMap((kind) =>
  kind.cells.map((cell) => ({ tx: cell.x / 32, ty: cell.y / 32 - 1, line: cell.y - kind.sortY, kind })),
);

describe("team_office wall sort lines (design export, spec/12 §4.3a)", () => {
  test("the design export lists every wall cell of the layout once", () => {
    const layoutWalls = layout.walls.flatMap((row, y) =>
      [...row].flatMap((ch, x) => (ch === "#" ? [`${x},${y}`] : [])),
    );
    expect(exportedCells.map((c) => `${c.tx},${c.ty}`).sort()).toEqual(layoutWalls.sort());
  });

  test("the tile of each wall cell is sorted at the cell bottom minus the exported sortY of its kind", () => {
    for (const cell of exportedCells) expect(lineAt(cell.tx, cell.ty)).toBe(cell.line);
  });

  test("the face body under a faced wall and the stacked rows of a tall wall use the wall's own line", () => {
    for (const cell of exportedCells) {
      if (!faced(cell.tx, cell.ty)) continue;
      expect(lineAt(cell.tx, cell.ty + 1)).toBe(cell.line);
    }
    for (const run of layout.tallWalls)
      for (let x = run.x; x < run.x + run.w; x++)
        if (faced(x, run.y)) expect(lineAt(x, run.y - run.extra)).toBe(lineAt(x, run.y));
  });

  test("a sort line is set exactly where a wall tile is drawn", () => {
    for (const [y, row] of map.walls.rows.entries())
      for (const [x, tile] of row.entries())
        expect(map.walls.sortY[y]?.[x] === EMPTY_TILE).toBe(tile === EMPTY_TILE);
  });

  test("the faced wall at column 2 of row 13 sorts at y 480, the foot of its drawn face", () => {
    expect(faced(2, 13)).toBe(true);
    expect(lineAt(2, 13)).toBe(480);
    expect(lineAt(2, 14)).toBe(480);
  });

  test("an avatar standing north of that wall is behind it, one standing south of its collider is in front", () => {
    const wall = wallTileDepth(2, 480);
    const northOfCollider = 13 * 32 + 32 - 34;
    const southOfCollider = 480 + 14 - 2;
    expect(worldDepth(2 * 32 + 16, northOfCollider)).toBeLessThan(wall);
    expect(worldDepth(2 * 32 + 16, 480 - 1)).toBeLessThan(wall);
    expect(worldDepth(2 * 32 + 16, southOfCollider)).toBeGreaterThan(wall);
  });
});

describe("team_office wall-hung items sort with their wall", () => {
  const hung = map.items.filter((item) => item.group === "wall-decor");
  const lines = new Set(map.walls.sortY.flat().filter((line) => line !== EMPTY_TILE));

  test("every wall-hung item has the sort line of a wall and no other item has one", () => {
    expect(hung.length).toBe(21);
    for (const item of hung) expect(lines.has(item.wallSortY as number)).toBe(true);
    for (const item of map.items.filter((i) => i.group !== "wall-decor"))
      expect(item.wallSortY).toBeUndefined();
  });

  test("an item hung on the face of the wall at row 21 sorts at that wall's line, 736", () => {
    const cell = exportedCells.find((c) => c.tx === 3 && c.ty === 21);
    expect(cell?.line).toBe(736);
    const onFace = hung.find((item) => item.x === 96 && item.y === 736);
    expect(onFace?.wallSortY).toBe(736);
  });

  test("a wall-hung item is drawn over the wall tiles of its line and under an avatar one pixel south", () => {
    for (const item of hung) {
      const line = item.wallSortY as number;
      const depth = itemDepth(item);
      expect(depth).toBeGreaterThan(wallTileDepth(60, line));
      expect(depth).toBeLessThan(worldDepth(0, line + 1));
    }
  });

  test("a tile of a wall that has an item hung on it is still sorted by the wall", () => {
    const item = hung.find((i) => i.x === 96 && i.y === 736);
    expect(tileAt(3, 22)).not.toBe(EMPTY_TILE);
    expect(lineAt(3, 22)).toBe(item?.wallSortY);
  });
});

describe("team_office wall caps without a collider (the avatar may walk onto them)", () => {
  const caps = (exported.walls as WallKindWithColliders[])
    .filter((kind) => kind.colliders.default.length === 0)
    .flatMap((kind) =>
      kind.cells.map((cell) => ({ tx: cell.x / 32, ty: cell.y / 32 - 1, line: cell.y - kind.sortY })),
    );

  test("the export has these six caps", () => {
    expect(caps.map((c) => `${c.tx},${c.ty}`).sort()).toEqual([
      "0,2",
      "14,2",
      "17,21",
      "25,2",
      "41,16",
      "43,2",
    ]);
  });

  test("an avatar on or above the line of a cap is behind it at every x of the tile", () => {
    for (const cap of caps)
      for (const dy of [-31, -1, 0])
        for (const dx of [0, 1, 16, 31]) {
          const x = cap.tx * 32 + dx;
          expect(worldDepth(x, cap.line + dy)).toBeLessThan(wallTileDepth(cap.tx, cap.line));
        }
  });

  test("the avatar at foot (1313, 544) is behind the cap of tile (41, 16), one pixel lower it is in front", () => {
    expect(lineAt(41, 16)).toBe(544);
    expect(worldDepth(1313, 544)).toBeLessThan(wallTileDepth(41, 544));
    expect(worldDepth(1313, 545)).toBeGreaterThan(wallTileDepth(41, 544));
  });
});

describe("team_office south perimeter strip", () => {
  test("an avatar below the south wall collider stays behind the wall tile up to the map edge", () => {
    const southKinds = exported.walls.filter((kind) => kind.cells.some((cell) => cell.y === 35 * 32));
    expect(southKinds.length).toBeGreaterThan(0);
    for (const kind of southKinds)
      for (const cell of kind.cells.filter((c) => c.y === 35 * 32))
        for (const foot of [1101, 1119, 1120])
          expect(worldDepth(cell.x + 16, foot)).toBeLessThan(wallTileDepth(cell.x / 32, cell.y - kind.sortY));
  });
});

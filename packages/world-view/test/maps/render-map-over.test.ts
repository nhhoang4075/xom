import { describe, expect, test } from "bun:test";
import { TEST_MAP_DATA } from "@xom/core/sim";
import { flatRenderMap } from "#src/maps/flat-render-map.ts";
import { formatRenderMap } from "#src/maps/format-render-map.ts";
import {
  EMPTY_TILE,
  OVER_LAYER,
  type RenderMap,
  TILESET_COLUMNS,
  tileFramePosition,
  tilesetFile,
  tilesetGrids,
} from "#src/maps/render-map.ts";
import teamOffice from "#src/maps/team-office.render.json" with { type: "json" };

const flat = flatRenderMap(TEST_MAP_DATA);
const overRows = flat.floor.rows.map((row) => row.map(() => EMPTY_TILE));
(overRows[1] as number[])[1] = 0;
const withOver: RenderMap = {
  ...flat,
  over: { tiles: [{ color: "#445566", ops: [] }], rows: overRows },
};

describe("over layer data", () => {
  test("a map without an over layer has the three base tilesets only", () => {
    expect(tilesetGrids(flat).map((g) => g.layer)).toEqual(["floor", "shadows", "walls"]);
  });

  test("a map with an over layer adds a fourth tileset named <mapKey>-over.png", () => {
    expect(tilesetGrids(withOver).map((g) => g.layer)).toEqual(["floor", "shadows", "walls", OVER_LAYER]);
    expect(tilesetFile("team_office", OVER_LAYER)).toBe("team_office-over.png");
    expect(tilesetFile("team_office", "walls")).toBe("team_office-walls.png");
  });

  test("team_office has no over data yet: nothing is drawn on the over layer", () => {
    expect((teamOffice as unknown as RenderMap).over).toBeUndefined();
  });

  test("formatRenderMap writes the over grid and the wall sort lines as valid JSON that reads back the same", () => {
    const text = formatRenderMap(withOver);
    const back = JSON.parse(text) as RenderMap;
    expect(back.over).toEqual(withOver.over);
    expect(back.walls.sortY).toEqual(withOver.walls.sortY);
    expect(back.floor).toEqual(withOver.floor);
    expect(formatRenderMap(flat)).not.toContain('"over"');
  });
});

describe("tileset frames (margin 2, spacing 2, 32 px tiles, 16 per row)", () => {
  test("tile 0 starts at 2, 2; the next tile is 34 px to the right; a new row starts every 16 tiles", () => {
    expect(tileFramePosition(0)).toEqual({ x: 2, y: 2 });
    expect(tileFramePosition(1)).toEqual({ x: 36, y: 2 });
    expect(tileFramePosition(TILESET_COLUMNS)).toEqual({ x: 2, y: 36 });
    expect(tileFramePosition(TILESET_COLUMNS + 3)).toEqual({ x: 104, y: 36 });
  });
});

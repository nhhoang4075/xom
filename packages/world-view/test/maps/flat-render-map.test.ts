import { describe, expect, test } from "bun:test";
import { TEST_MAP_DATA } from "@xom/core/sim";
import { flatRenderMap } from "#src/maps/flat-render-map.ts";

describe("flatRenderMap", () => {
  const map = flatRenderMap(TEST_MAP_DATA);

  test("one wall op per blocked tile and floor only on free tiles", () => {
    TEST_MAP_DATA.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        expect(map.floor.rows[y]?.[x] === -1).toBe(row[x] === "#");
        expect(map.walls.rows[y]?.[x] === -1).toBe(row[x] !== "#");
      }
    });
  });

  test("every flat wall tile sorts at its bottom edge, empty cells have no sort line", () => {
    TEST_MAP_DATA.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++)
        expect(map.walls.sortY[y]?.[x]).toBe(row[x] === "#" ? (y + 1) * 32 : -1);
    });
  });

  test("zones keep the sim keys, names and rects", () => {
    expect(map.zones.map((z) => [z.mapKey, z.name, z.rect])).toEqual(
      TEST_MAP_DATA.zones.map((z) => [z.mapKey, z.name, z.rect]),
    );
  });
});

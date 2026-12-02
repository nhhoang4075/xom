import { describe, expect, test } from "bun:test";
import { TEST_MAP_DATA } from "@xom/core/sim";
import { flatRenderMap } from "#src/maps/flat-render-map.ts";

describe("flatRenderMap", () => {
  const map = flatRenderMap(TEST_MAP_DATA);

  test("one wall op per blocked tile and floor only on free tiles", () => {
    const blocked = TEST_MAP_DATA.rows.join("").split("#").length - 1;
    expect(map.walls).toHaveLength(blocked);
    TEST_MAP_DATA.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) expect(map.floor.rows[y]?.[x] === ".").toBe(row[x] === "#");
    });
  });

  test("zones keep the sim keys, names and rects", () => {
    expect(map.zones.map((z) => [z.mapKey, z.name, z.rect])).toEqual(
      TEST_MAP_DATA.zones.map((z) => [z.mapKey, z.name, z.rect]),
    );
  });
});

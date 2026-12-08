import { expect, test } from "bun:test";
import { TEAM_OFFICE_MAP_DATA, TEST_MAP_DATA, templateMap } from "#src/sim/index.ts";

test("templates keep every zone open while private zones are deferred (spec/02 §2.2)", () => {
  for (const key of ["team_office", "club_house", "class_hall", "cozy_house"]) {
    const source = key === "team_office" ? TEAM_OFFICE_MAP_DATA : TEST_MAP_DATA;
    const map = templateMap(key);
    expect(map.zones.length).toBeGreaterThan(0);
    expect(map.zones.every((zone) => zone.privacy === "open")).toBe(true);
    expect(map.zones.map((zone) => zone.mode)).toEqual(source.zones.map((zone) => zone.mode));
  }
});

test("the shared test fixture keeps its private zone for the existing rule tests", () => {
  templateMap("club_house");
  expect(TEST_MAP_DATA.zones.some((zone) => zone.privacy === "private")).toBe(true);
});

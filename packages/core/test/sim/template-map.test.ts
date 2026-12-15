import { expect, test } from "bun:test";
import { FURNITURE_ITEMS } from "#src/catalog/items.ts";
import { TEAM_OFFICE_MAP_DATA, TEST_MAP_DATA, templateBuiltinItems, templateMap } from "#src/sim/index.ts";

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

test("team_office has the required built-in items: cabinet and calendar in the lobby, a whiteboard (spec/12 §4.5)", () => {
  const items = templateBuiltinItems("team_office");
  const builtinKeys = new Set(FURNITURE_ITEMS.filter((f) => f.builtin).map((f) => f.itemKey));
  const lobby = items.filter((i) => i.zoneKey === null).map((i) => i.itemKey);
  expect(lobby).toContain("cabinet");
  expect(lobby).toContain("calendar");
  expect(items.some((i) => i.itemKey === "whiteboard")).toBe(true);
  expect(items.every((i) => builtinKeys.has(i.itemKey))).toBe(true);
  expect(items.every((i) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(i.templateObjectKey))).toBe(true);
  expect(new Set(items.map((i) => i.templateObjectKey)).size).toBe(items.length);
  const zoneKeys = new Set(templateMap("team_office").zones.map((z) => z.mapKey));
  expect(items.every((i) => i.zoneKey === null || zoneKeys.has(i.zoneKey))).toBe(true);
});

test("each team_office whiteboard is one drawn interactable carrying the same key", () => {
  const boards = templateBuiltinItems("team_office").filter((i) => i.itemKey === "whiteboard");
  for (const board of boards) {
    const hits = (TEAM_OFFICE_MAP_DATA.interactables ?? []).filter(
      (n) => n.templateObjectKey === board.templateObjectKey,
    );
    expect(hits).toHaveLength(1);
    expect(hits[0]?.function).toBe("whiteboard");
  }
  expect(boards.map((b) => b.templateObjectKey).sort()).toEqual([
    "meeting-a-whiteboard",
    "meeting-b-whiteboard",
  ]);
});

test("the team office recorder belongs to the drawn camera in meeting room B (spec/12 §4.5)", () => {
  expect(FURNITURE_ITEMS.find((item) => item.itemKey === "recorder")).toMatchObject({
    builtin: true,
    price: null,
    minSpaceLevel: 1,
    removable: false,
    zoneOnly: true,
    limit: { perSpace: 1 },
  });
  const recorders = templateBuiltinItems("team_office").filter((item) => item.itemKey === "recorder");
  expect(recorders).toEqual([
    {
      templateObjectKey: "meeting-b-recorder",
      itemKey: "recorder",
      tx: 16,
      ty: 5,
      dir: "down",
      zoneKey: "meeting-b",
    },
  ]);
  const cameras = TEAM_OFFICE_MAP_DATA.interactables?.filter((item) => item.function === "recorder");
  expect(cameras).toHaveLength(1);
  expect(cameras?.[0]?.templateObjectKey).toBe("meeting-b-recorder");
});

test("templates without a drawn map have no built-in items yet", () => {
  for (const key of ["club_house", "class_hall", "cozy_house", "unknown"])
    expect(templateBuiltinItems(key)).toEqual([]);
});

import { describe, expect, test } from "bun:test";
import { createMap, type MapInteractable, nearbyInteractables } from "#src/sim/index.ts";
import { buildTeamOfficeMap } from "#src/sim/maps/team-office.ts";

const rectItem = (key: string, x: number, w = 100): MapInteractable => ({
  interactableKey: key,
  function: "cabinet",
  shapes: [{ type: "rect", x, y: 0, w, h: 100 }],
});

describe("nearbyInteractables", () => {
  test("lists only areas that contain the feet, nearest centre first", () => {
    const list = [rectItem("far", 0, 200), rectItem("near", 40), rectItem("away", 500)];
    const hits = nearbyInteractables(list, 60, 50);
    expect(hits.map((h) => h.interactable.interactableKey)).toEqual(["near", "far"]);
  });

  test("caps the list and breaks ties by key", () => {
    const list = ["d", "c", "b", "a"].map((k) => rectItem(k, 0));
    const hits = nearbyInteractables(list, 50, 50, 3);
    expect(hits.map((h) => h.interactable.interactableKey)).toEqual(["a", "b", "c"]);
  });

  test("returns nothing outside every area", () => {
    expect(nearbyInteractables([rectItem("a", 0)], 300, 50)).toEqual([]);
  });
});

describe("team_office interactables", () => {
  const map = createMap(buildTeamOfficeMap());

  test("two whiteboards, one document cabinet and one table tennis table, the camera being a placed item", () => {
    const count = (fn: string) => map.interactables.filter((i) => i.function === fn).length;
    expect(count("whiteboard")).toBe(2);
    expect(count("recorder")).toBe(0);
    expect(count("cabinet")).toBe(1);
    expect(count("table_tennis")).toBe(1);
    expect(map.interactables).toHaveLength(4);
  });

  test("standing in front of the meeting A whiteboard offers it", () => {
    const hits = nearbyInteractables(map.interactables, 254, 138);
    expect(hits.some((h) => h.interactable.function === "whiteboard")).toBe(true);
  });
});

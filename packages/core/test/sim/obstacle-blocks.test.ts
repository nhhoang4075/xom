import { describe, expect, test } from "bun:test";
import { boxOverlapsShape, createMap, obstacleBlocks, TEAM_OFFICE_MAP_DATA } from "@xom/core/sim";

const footBox = (x: number, y: number) => ({ left: x - 14, right: x + 14, top: y - 14, bottom: y });
const DOOR_CENTER_FOOT = { x: 224, y: 470 };
const LEFT_POST_FOOT = { x: 193, y: 470 };
const FREE_FOOT = { x: 224, y: 560 };

describe("obstacles drawn by the debug overlay", () => {
  const data = TEAM_OFFICE_MAP_DATA;
  const obstacles = data.obstacles ?? [];

  test("an obstacle without a door is always drawn", () => {
    for (const o of obstacles.filter((x) => x.doorKey === undefined))
      expect(obstacleBlocks(o, () => true)).toBe(true);
  });

  test("a door obstacle is drawn only in its own door state", () => {
    const closedOnly = obstacles.find((o) => o.doorKey === "door:meeting-a" && o.when === "closed");
    const openOnly = obstacles.find((o) => o.doorKey === "door:meeting-a" && o.when === "open");
    expect(closedOnly && obstacleBlocks(closedOnly, () => false)).toBe(true);
    expect(closedOnly && obstacleBlocks(closedOnly, () => true)).toBe(false);
    expect(openOnly && obstacleBlocks(openOnly, () => true)).toBe(true);
    expect(openOnly && obstacleBlocks(openOnly, () => false)).toBe(false);
  });

  test("the drawn obstacles block exactly where the simulation blocks, for both door states", () => {
    for (const open of [false, true]) {
      const sim = createMap({ ...data, doors: data.doors ?? [] });
      sim.setDoorOpen("door:meeting-a", open);
      for (const foot of [DOOR_CENTER_FOOT, LEFT_POST_FOOT, FREE_FOOT]) {
        const box = footBox(foot.x, foot.y);
        const drawn = obstacles
          .filter((o) => obstacleBlocks(o, (key) => (key === "door:meeting-a" ? open : false)))
          .some((o) => boxOverlapsShape(box, o.shape));
        expect(drawn).toBe(sim.overlapsObstacle(box));
      }
    }
  });
});

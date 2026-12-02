/** Builds the `team_office` map (F-WLD-02) from the generated drawn data. Pure: no I/O. */
import type { InteractTrigger } from "@xom/protocol/world";
import type { MapData, MapDoor, MapObstacle } from "#src/sim/map.ts";
import { TEAM_OFFICE_DATA } from "#src/sim/maps/team-office.data.ts";
import { colliderShapes, type PlacedShape, placeShape, placeShapes } from "#src/sim/shapes.ts";

/** Zone ids of team_office: fixed so the api (zone rows) and the world agree. */
const zoneId = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;

/**
 * Builds the team_office {@link MapData}.
 * Walls and items block by their drawn shapes (spec/12 §4.3a); items without a collider do not block.
 * A door blocks with `collider.default` while closed and with `collider.open` while open (falls back to default).
 */
export function buildTeamOfficeMap(): MapData {
  const d = TEAM_OFFICE_DATA;
  const obstacles: MapObstacle[] = [];
  const triggers = new Map<string, PlacedShape[]>();
  const kinds = new Map<string, InteractTrigger>();

  // Each wall cell is a special item; cells of one kind share its shapes, placed at the cell bottom-left.
  for (const kind of d.walls)
    for (const [x, y] of kind.cells)
      for (const shape of placeShapes(colliderShapes(kind.colliders, "default"), { x, y }))
        obstacles.push({ shape });

  for (const item of d.items) {
    if (item.doorKey === undefined) {
      for (const shape of placeShapes(item.colliders.default, item.at)) obstacles.push({ shape });
      continue;
    }
    for (const shape of placeShapes(colliderShapes(item.colliders, "default"), item.at))
      obstacles.push({ shape, doorKey: item.doorKey, when: "closed" });
    for (const shape of placeShapes(colliderShapes(item.colliders, "open"), item.at))
      obstacles.push({ shape, doorKey: item.doorKey, when: "open" });
    const list = triggers.get(item.doorKey) ?? [];
    for (const s of item.interact) list.push(placeShape(s, item.at));
    triggers.set(item.doorKey, list);
    if (!kinds.has(item.doorKey)) kinds.set(item.doorKey, item.trigger ?? "auto");
  }

  const doors: MapDoor[] = [...triggers].map(([doorKey, t]) => ({
    doorKey,
    triggers: t,
    trigger: kinds.get(doorKey),
  }));
  return {
    mapKey: d.mapKey,
    width: d.width,
    height: d.height,
    rows: d.rows,
    zones: d.zones.map((z, i) => ({ ...z, zoneId: zoneId(i + 1) })),
    areas: d.areas.map((a) => ({ ...a, unlocked: false })),
    spawns: d.spawns,
    obstacles,
    doors,
  };
}

/** Prebuilt team_office map data. */
export const TEAM_OFFICE_MAP_DATA: MapData = buildTeamOfficeMap();

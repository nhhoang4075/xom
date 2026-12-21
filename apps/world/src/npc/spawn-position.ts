import { canStand, type PathPoint, type SpaceSim, TILE_PX, zoneAtFoot } from "@xom/core/sim";
import type { NpcKey } from "@xom/protocol";

export function residentSpawnPosition(sim: SpaceSim, npcKey: NpcKey): PathPoint | undefined {
  if (npcKey === "an") return { x: 1008, y: 86 };
  if (npcKey !== "muc") return;
  const focus = sim.map.zones.find((zone) => zone.mapKey === "focus");
  if (!focus) return;
  const stand = { map: sim.map, currentZoneId: focus.zoneId, entry: () => ({ allow: true as const }) };
  const shelves = [
    { x: 21 * TILE_PX, y: 28 * TILE_PX },
    { x: 35 * TILE_PX, y: 28 * TILE_PX },
  ];
  for (const shelf of shelves) {
    const points: PathPoint[] = [];
    for (let dy = -64; dy <= 64; dy += 8) {
      for (let dx = -64; dx <= 64; dx += 8) points.push({ x: shelf.x + dx, y: shelf.y + dy });
    }
    points.sort(
      (a, b) => Math.hypot(a.x - shelf.x, a.y - shelf.y) - Math.hypot(b.x - shelf.x, b.y - shelf.y),
    );
    const point = points.find(
      ({ x, y }) =>
        zoneAtFoot(sim.map, x, y) === focus.zoneId &&
        canStand(stand, x, y, sim.map.topElevationAt(x, y - 1)) === true,
    );
    if (point) return point;
  }
}

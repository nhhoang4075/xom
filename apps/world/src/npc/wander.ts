import {
  boxOverlapsShape,
  canStand,
  footBox,
  type PathPoint,
  PROXIMITY_ON_TILES,
  type SimMap,
  STEP_PX,
  shapeBounds,
  TILE_PX,
  zoneAtFoot,
} from "@xom/core/sim";

type Walker = PathPoint & { userId: string; elevation: number };
const distance = (a: PathPoint, b: PathPoint) => Math.hypot(a.x - b.x, a.y - b.y);
const near = PROXIMITY_ON_TILES * TILE_PX;

export function restDelayMs(random: () => number = Math.random) {
  const kind = random();
  if (kind < 0.5) return 2500 + random() * 4500;
  if (kind < 0.85) return 7000 + random() * 11000;
  return 18000 + random() * 22000;
}

export function createNpcWander(map: SimMap, canVisit: (point: PathPoint) => boolean, random = Math.random) {
  const seats = map.interactables
    .filter((item) => item.function === "table_tennis")
    .flatMap((item) => item.shapes);
  const sides = seats.map((shape) => {
    const box = shapeBounds(shape);
    return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
  });
  const pantry = map.zones.find((zone) => zone.mapKey === "pantry")?.zoneId;
  const recent: PathPoint[] = [];
  const zone = (p: PathPoint) => zoneAtFoot(map, p.x, p.y);
  const stand = { map, currentZoneId: null, entry: () => ({ allow: true as const }) };
  let nextEncounter = 0;

  function safe(point: PathPoint, elevation: number) {
    return (
      !seats.some((shape) => boxOverlapsShape(footBox(point), shape)) &&
      canStand(stand, point.x, point.y, elevation) === true &&
      canVisit(point)
    );
  }

  function destination(
    self: Walker,
    players: Iterable<Walker>,
    reachable?: (point: PathPoint) => boolean,
  ): PathPoint | null {
    const others = [...players].filter((p) => p.userId !== self.userId && canVisit(p));
    const short: PathPoint[] = [];
    const long: PathPoint[] = [];
    const coffee: PathPoint[] = [];
    const courtside: PathPoint[] = [];
    const social: PathPoint[] = [];
    for (let x = TILE_PX / 2; x < map.widthPx; x += TILE_PX) {
      for (let y = TILE_PX / 2; y < map.heightPx; y += TILE_PX) {
        const p = { x, y };
        const gap = distance(self, p);
        if (gap < near || recent.some((q) => distance(p, q) < near)) continue;
        const level = map.topElevationAt(x, y);
        if (!safe(p, level)) continue;
        const room = zone(p);
        let count = 0;
        let crowded = false;
        for (const other of others) {
          if (other.elevation !== level) continue;
          const d = distance(other, p);
          if (d < 1.5 * TILE_PX) {
            crowded = true;
            break;
          }
          if (d < near && zone(other) === room) count++;
        }
        if (crowded) continue;
        if (gap <= 8 * TILE_PX) short.push(p);
        else if (gap <= 32 * TILE_PX) long.push(p);
        if (room === pantry) coffee.push(p);
        if (sides.some((side) => distance(side, p) <= near)) courtside.push(p);
        if (count > 0) for (let i = 0; i < Math.min(9, count * count); i++) social.push(p);
      }
    }
    const options = [
      { points: short, weight: 54 },
      { points: long, weight: 17 },
      { points: coffee, weight: 6 },
      { points: courtside, weight: 3 },
      { points: social, weight: 20 },
    ].filter((o) => o.points.length);
    let draw = random() * options.reduce((total, o) => total + o.weight, 0);
    for (const { points, weight } of options) {
      draw -= weight;
      if (draw >= 0) continue;
      const start = Math.floor(random() * points.length);
      for (let i = 0; i < Math.min(4, points.length); i++) {
        const chosen = points[(start + i) % points.length];
        if (!chosen || (reachable && !reachable(chosen))) continue;
        recent.push(chosen);
        if (recent.length > 5) recent.shift();
        return chosen;
      }
    }
    return null;
  }

  function encounter(self: Walker, players: Iterable<Walker>, now: number) {
    if (now < nextEncounter) return null;
    const other = [...players].find(
      (p) =>
        p.userId !== self.userId &&
        p.elevation === self.elevation &&
        distance(self, p) <= near &&
        distance(self, p) >= 1.5 * TILE_PX &&
        zone(self) === zone(p) &&
        canVisit(p),
    );
    if (!other) return null;
    nextEncounter = now + 4000;
    if (random() >= 0.55) return null;
    const x = other.x - self.x;
    const y = other.y - self.y;
    const dx = Math.abs(x) >= Math.abs(y) ? Math.sign(x) : 0;
    const dy = dx === 0 ? Math.sign(y) : 0;
    const next = { x: self.x + dx * STEP_PX, y: self.y + dy * STEP_PX };
    if (zone(self) !== zone(next) || !safe(next, self.elevation)) return null;
    nextEncounter = now + 18000;
    return { dx, dy };
  }

  return { destination, encounter };
}

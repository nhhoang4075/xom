import { TILE_PX } from "#src/sim/map.ts";
import { canStand, footBox, footTx, footTy } from "#src/sim/movement.ts";
import { boxOverlapsShape, type PlacedShape } from "#src/sim/shapes.ts";
import type { Avatar, SimState } from "#src/sim/space/sim-types.ts";
import { overlapsAnotherAvatar, type SpawnState } from "#src/sim/space/spawn-position.ts";
import { clearInputs } from "./avatar-inputs.ts";

const MAX_RING_TILES = 6;

export function stepOffShapes(
  state: Pick<SimState, "map" | "avatars"> & SpawnState,
  shapes: readonly PlacedShape[],
): void {
  for (const av of state.avatars.values()) {
    if (av.elevation !== 0 || !shapes.some((shape) => boxOverlapsShape(footBox(av), shape))) continue;
    const position = nearestFreeTile(state, av);
    if (!position) continue;
    clearInputs(av);
    av.x = position.x;
    av.y = position.y;
    av.moving = false;
  }
}

function nearestFreeTile(
  state: Pick<SimState, "map" | "avatars"> & SpawnState,
  av: Avatar,
): { x: number; y: number } | null {
  const { map } = state;
  const walls = { map, currentZoneId: null, entry: () => ({ allow: true as const }) };
  const zoneId = map.zoneIdAt(footTx(av.x), footTy(av.y));
  const candidates: { x: number; y: number }[] = [];
  for (let dy = -MAX_RING_TILES; dy <= MAX_RING_TILES; dy++)
    for (let dx = -MAX_RING_TILES; dx <= MAX_RING_TILES; dx++) {
      const tx = footTx(av.x) + dx;
      const ty = footTy(av.y) + dy;
      if (map.zoneIdAt(tx, ty) !== zoneId) continue;
      candidates.push({ x: tx * TILE_PX + TILE_PX / 2, y: ty * TILE_PX + TILE_PX / 2 });
    }
  candidates.sort((a, b) => Math.hypot(a.x - av.x, a.y - av.y) - Math.hypot(b.x - av.x, b.y - av.y));
  return (
    candidates.find(
      ({ x, y }) => canStand(walls, x, y) === true && !overlapsAnotherAvatar(state, x, y, av.userId),
    ) ?? null
  );
}

import { TILE_PX } from "#src/sim/map.ts";
import { canStand, footTx, footTy } from "#src/sim/movement.ts";
import type { Avatar, SimResult } from "#src/sim/space/sim-types.ts";
import {
  joinPosition,
  overlapsAnotherAvatar,
  pickPosition,
  type SpawnState,
} from "#src/sim/space/spawn-position.ts";
import { exitZone, type OccupancyState } from "#src/sim/zone/zone-occupancy.ts";
import { clearInputs } from "./avatar-inputs.ts";

export type MoveOutState = OccupancyState & SpawnState;

const MAX_SEARCH_TILES = 4096;

export function moveOutOfZone(state: MoveOutState, av: Avatar, now: number, r: SimResult): void {
  if (av.zoneId) relocate(state, av, null, now, r);
}

export function moveOffPlacedShapes(state: MoveOutState, av: Avatar, now: number, r: SimResult): void {
  relocate(state, av, av.zoneId, now, r);
}

function relocate(state: MoveOutState, av: Avatar, zoneId: string | null, now: number, r: SimResult): void {
  const near = nearestFreeTile(state, av, zoneId);
  const position =
    near ??
    pickPosition(
      state,
      { userId: av.userId, role: av.role, zoneAccess: [...av.zoneAccess], savedPosition: null },
      { excludeUserId: av.userId },
    ) ??
    joinPosition(state, { userId: av.userId, role: av.role, savedPosition: null });
  clearInputs(av);
  if (!near || zoneId !== av.zoneId) exitZone(state, av, now, r);
  av.x = position.x;
  av.y = position.y;
  av.elevation = position.elevation;
  av.moving = false;
}

function nearestFreeTile(
  state: MoveOutState,
  av: Avatar,
  zoneId: string | null,
): { x: number; y: number; elevation: number } | null {
  const { map } = state;
  const walls = { map, currentZoneId: null, entry: () => ({ allow: true as const }) };
  const occupied = new Set(
    [...state.avatars.values()]
      .filter((other) => other.userId !== av.userId && other.elevation === 0)
      .map((other) => `${footTx(other.x)}:${footTy(other.y)}`),
  );
  const start = { tx: footTx(av.x), ty: footTy(av.y) };
  const seen = new Set([`${start.tx}:${start.ty}`]);
  const queue = [start];
  for (let head = 0; head < queue.length && head < MAX_SEARCH_TILES; head++) {
    const { tx, ty } = queue[head] as { tx: number; ty: number };
    const x = tx * TILE_PX + TILE_PX / 2;
    const y = ty * TILE_PX + TILE_PX / 2;
    const free = canStand(walls, x, y) === true;
    if (head > 0 && !free) continue;
    if (
      free &&
      map.zoneIdAt(tx, ty) === zoneId &&
      !occupied.has(`${tx}:${ty}`) &&
      !overlapsAnotherAvatar(state, x, y, av.userId)
    )
      return { x, y, elevation: 0 };
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const next = { tx: tx + dx, ty: ty + dy };
      const key = `${next.tx}:${next.ty}`;
      if (next.tx < 0 || next.ty < 0 || next.tx >= map.width || next.ty >= map.height || seen.has(key))
        continue;
      seen.add(key);
      queue.push(next);
    }
  }
  return null;
}

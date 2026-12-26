import { TILE_PX } from "#src/sim/map.ts";
import { footBox, footTx, footTy } from "#src/sim/movement.ts";
import { canStandAt, type ZoneEntryState } from "#src/sim/zone/zone-entry.ts";
import { type SimState, SPAWN_JITTER_TILES, type SpawnParams, type Subject } from "./sim-types.ts";

export type SpawnState = ZoneEntryState & Pick<SimState, "avatars" | "random">;

export interface SpawnPickOptions {
  excludeUserId?: string;
  excludeTile?: { tx: number; ty: number };
  now?: number;
}

export function overlapsAnotherAvatar(
  state: SpawnState,
  x: number,
  y: number,
  excludeUserId: string | undefined,
  elevation = 0,
): boolean {
  const box = footBox({ x, y });
  for (const avatar of state.avatars.values()) {
    if (avatar.userId === excludeUserId || avatar.elevation !== elevation) continue;
    const other = footBox(avatar);
    if (box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top)
      return true;
  }
  return false;
}

export function allocShortId(state: Pick<SimState, "nextShortId" | "freedShortIds">): number {
  let id: number;
  if (state.nextShortId <= 65_535) id = state.nextShortId++;
  else {
    const reused = state.freedShortIds.shift();
    if (reused === undefined) throw new Error("space is full: no shortId left");
    id = reused;
  }
  return id;
}

function standable(
  state: ZoneEntryState,
  p: SpawnParams,
  x: number,
  y: number,
  now: number,
  elevation = 0,
): boolean {
  const subject: Subject = {
    userId: p.userId,
    role: p.role,
    zoneId: null,
    zoneAccess: new Set(p.zoneAccess ?? []),
    passes: new Map(),
  };
  return canStandAt(state, subject, x, y, now, elevation) === true;
}

function positionAvailable(
  state: SpawnState,
  p: SpawnParams,
  x: number,
  y: number,
  occupiedTiles: ReadonlySet<string>,
  options: SpawnPickOptions,
): boolean {
  const tx = footTx(x);
  const ty = footTy(y);
  if (state.map.zoneIdAt(tx, ty) !== null) return false;
  if (occupiedTiles.has(`${tx}:${ty}`)) return false;
  if (options.excludeTile?.tx === tx && options.excludeTile?.ty === ty) return false;
  if (overlapsAnotherAvatar(state, x, y, options.excludeUserId)) return false;
  return standable(state, p, x, y, options.now ?? 0);
}

function freePositionNearSpawn(
  state: SpawnState,
  p: SpawnParams,
  spawn: { tx: number; ty: number },
  occupiedTiles: ReadonlySet<string>,
  options: SpawnPickOptions,
): { x: number; y: number; elevation: number } | null {
  const cx = spawn.tx * TILE_PX + TILE_PX / 2;
  const cy = spawn.ty * TILE_PX + TILE_PX / 2;
  const radius = SPAWN_JITTER_TILES * TILE_PX;
  for (let i = 0; i < 12; i++) {
    const angle = state.random() * Math.PI * 2;
    const distance = Math.sqrt(state.random()) * radius;
    const x = Math.round(cx + Math.cos(angle) * distance);
    const y = Math.round(cy + Math.sin(angle) * distance);
    if (positionAvailable(state, p, x, y, occupiedTiles, options)) return { x, y, elevation: 0 };
  }
  for (let dy = -radius; dy <= radius; dy++)
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > radius * radius) continue;
      const x = Math.round(cx + dx);
      const y = Math.round(cy + dy);
      if (positionAvailable(state, p, x, y, occupiedTiles, options)) return { x, y, elevation: 0 };
    }
  return null;
}

export function pickPosition(
  state: SpawnState,
  p: SpawnParams,
  options: SpawnPickOptions = {},
): { x: number; y: number; elevation: number } | null {
  const saved = p.savedPosition;
  const savedElevation = saved?.elevation ?? 0;
  const savedTx = saved ? footTx(saved.x) : -1;
  const savedTy = saved ? footTy(saved.y) : -1;
  if (
    saved &&
    standable(state, p, saved.x, saved.y, options.now ?? 0, savedElevation) &&
    !(options.excludeTile?.tx === savedTx && options.excludeTile?.ty === savedTy) &&
    !overlapsAnotherAvatar(state, saved.x, saved.y, options.excludeUserId, savedElevation) &&
    ![...state.avatars.values()].some(
      (avatar) =>
        avatar.userId !== options.excludeUserId &&
        avatar.elevation === savedElevation &&
        footTx(avatar.x) === savedTx &&
        footTy(avatar.y) === savedTy,
    )
  )
    return { x: saved.x, y: saved.y, elevation: savedElevation };

  const occupiedTiles = new Set(
    [...state.avatars.values()]
      .filter((avatar) => avatar.userId !== options.excludeUserId && avatar.elevation === 0)
      .map((avatar) => `${footTx(avatar.x)}:${footTy(avatar.y)}`),
  );
  const spawns = state.map.spawns.length ? state.map.spawns : [{ tx: 1, ty: 1 }];
  const availableSpawns = spawns.filter((spawn) => {
    const x = spawn.tx * TILE_PX + TILE_PX / 2;
    const y = spawn.ty * TILE_PX + TILE_PX / 2;
    return (
      state.map.zoneIdAt(spawn.tx, spawn.ty) === null &&
      !state.map.isBlockedTile(spawn.tx, spawn.ty) &&
      standable(state, p, x, y, options.now ?? 0)
    );
  });
  const orderedSpawns = availableSpawns
    .map((spawn, index) => {
      const x = spawn.tx * TILE_PX + TILE_PX / 2;
      const y = spawn.ty * TILE_PX + TILE_PX / 2;
      const crowd = [...state.avatars.values()].filter(
        (avatar) =>
          avatar.userId !== options.excludeUserId && Math.hypot(avatar.x - x, avatar.y - y) < TILE_PX,
      ).length;
      return { spawn, index, crowd };
    })
    .sort((a, b) => a.crowd - b.crowd || a.index - b.index);

  for (const { spawn } of orderedSpawns) {
    const position = freePositionNearSpawn(state, p, spawn, occupiedTiles, options);
    if (position) return position;
  }
  return null;
}

export function joinPosition(
  state: SpawnState,
  p: SpawnParams,
  now = 0,
): { x: number; y: number; elevation: number } {
  const picked = pickPosition(state, p, { now });
  if (picked) return picked;
  const spawns = state.map.spawns.length ? state.map.spawns : [{ tx: 1, ty: 1 }];
  let best = spawns[0] as { tx: number; ty: number };
  let bestCrowd = Number.POSITIVE_INFINITY;
  for (const spawn of spawns) {
    const cx = spawn.tx * TILE_PX + TILE_PX / 2;
    const cy = spawn.ty * TILE_PX + TILE_PX / 2;
    let crowd = 0;
    for (const other of state.avatars.values()) if (Math.hypot(other.x - cx, other.y - cy) < TILE_PX) crowd++;
    if (crowd < bestCrowd) {
      best = spawn;
      bestCrowd = crowd;
    }
  }
  return { x: best.tx * TILE_PX + TILE_PX / 2, y: best.ty * TILE_PX + TILE_PX / 2, elevation: 0 };
}

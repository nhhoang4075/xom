import { TILE_PX } from "#src/sim/map.ts";
import { footTx, footTy } from "#src/sim/movement.ts";
import { canStandAt, type ZoneEntryState } from "#src/sim/zone/zone-entry.ts";
import { type SimState, SPAWN_JITTER_TILES, type SpawnParams, type Subject } from "./sim-types.ts";

export type SpawnState = ZoneEntryState & Pick<SimState, "avatars" | "random">;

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

function standable(state: ZoneEntryState, p: SpawnParams, x: number, y: number, elevation = 0): boolean {
  const subject: Subject = {
    role: p.role,
    zoneId: null,
    zoneAccess: new Set(p.zoneAccess ?? []),
    passes: new Map(),
  };
  return canStandAt(state, subject, x, y, 0, elevation) === true;
}

export function pickPosition(state: SpawnState, p: SpawnParams): { x: number; y: number; elevation: number } {
  const saved = p.savedPosition;
  const savedElevation = saved?.elevation ?? 0;
  if (saved && standable(state, p, saved.x, saved.y, savedElevation))
    return { x: saved.x, y: saved.y, elevation: savedElevation };

  const spawns = state.map.spawns.length ? state.map.spawns : [{ tx: 1, ty: 1 }];
  let best = spawns[0] as { tx: number; ty: number };
  let bestCrowd = Number.POSITIVE_INFINITY;
  for (const s of spawns) {
    const cx = s.tx * TILE_PX + TILE_PX / 2;
    const cy = s.ty * TILE_PX + TILE_PX / 2;
    let crowd = 0;
    for (const o of state.avatars.values()) if (Math.hypot(o.x - cx, o.y - cy) < TILE_PX) crowd++;
    if (crowd < bestCrowd) {
      best = s;
      bestCrowd = crowd;
    }
  }
  const cx = best.tx * TILE_PX + TILE_PX / 2;
  const cy = best.ty * TILE_PX + TILE_PX / 2;
  const R = SPAWN_JITTER_TILES * TILE_PX;
  for (let i = 0; i < 12; i++) {
    const ang = state.random() * Math.PI * 2;
    const rad = Math.sqrt(state.random()) * R;
    const x = Math.round(cx + Math.cos(ang) * rad);
    const y = Math.round(cy + Math.sin(ang) * rad);
    if (standable(state, p, x, y) && state.map.zoneIdAt(footTx(x), footTy(y)) === null)
      return { x, y, elevation: 0 };
  }
  return { x: cx, y: cy, elevation: 0 };
}

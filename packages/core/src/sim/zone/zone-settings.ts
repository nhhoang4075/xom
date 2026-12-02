import type { MapZoneData, ZoneMode } from "#src/sim/map.ts";
import { emptyResult } from "#src/sim/space/sim-replies.ts";
import type { SimResult, SimState } from "#src/sim/space/sim-types.ts";

export function configureZone(
  state: Pick<SimState, "zones">,
  zoneId: string,
  patch: { name: string; privacy: MapZoneData["privacy"]; mode: ZoneMode },
  now: number,
): SimResult {
  const r = emptyResult();
  const z = state.zones.get(zoneId);
  if (!z) return r;
  Object.assign(z, patch);
  r.out.push({ to: { kind: "space" }, message: { type: "zone:configured", zoneId, ...patch, t: now } });
  return r;
}

export function unlockArea(
  state: Pick<SimState, "map">,
  areaKey: string,
  questId: string | null,
  now: number,
): SimResult {
  const r = emptyResult();
  if (state.map.unlockArea(areaKey))
    r.out.push({ to: { kind: "space" }, message: { type: "area:unlocked", areaKey, questId, t: now } });
  return r;
}

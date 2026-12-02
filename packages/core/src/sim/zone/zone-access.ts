import type { Role } from "#src/rules/zone.ts";
import { emptyResult, toUser } from "#src/sim/space/sim-replies.ts";
import type { SimResult, SimState } from "#src/sim/space/sim-types.ts";

export type AccessState = Pick<SimState, "avatars">;

export function setZoneAccess(
  state: AccessState,
  userId: string,
  zoneIds: readonly string[],
  now: number,
): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av) return r;
  const next = new Set(zoneIds);
  const changed = next.size !== av.zoneAccess.size || [...next].some((id) => !av.zoneAccess.has(id));
  av.zoneAccess = next;
  if (changed)
    r.out.push({
      to: toUser(userId),
      message: { type: "zone:access_changed", zoneIds: [...next], t: now },
    });
  return r;
}

export function setRole(state: AccessState, userId: string, role: Role): SimResult {
  const av = state.avatars.get(userId);
  if (av) av.role = role;
  return emptyResult();
}

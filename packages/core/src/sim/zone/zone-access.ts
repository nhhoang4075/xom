import { decideZoneEntry, type Role } from "#src/rules/zone.ts";
import { clearInputs } from "#src/sim/avatar/avatar-inputs.ts";
import { emptyResult, toUser } from "#src/sim/space/sim-replies.ts";
import type { Avatar, SimResult, SimState } from "#src/sim/space/sim-types.ts";
import { pickPosition, type SpawnState } from "#src/sim/space/spawn-position.ts";
import { hasPass } from "./zone-entry.ts";
import { exitZone, type OccupancyState } from "./zone-occupancy.ts";

export type AccessState = OccupancyState & SpawnState & Pick<SimState, "avatars">;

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
  enforceZoneAccess(state, av, now, r);
  return r;
}

export function setRole(state: AccessState, userId: string, role: Role, now: number): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av) return r;
  av.role = role;
  enforceZoneAccess(state, av, now, r);
  return r;
}

export function enforceZoneAccess(state: AccessState, av: Avatar, now: number, r: SimResult): void {
  const zoneId = av.zoneId;
  const z = zoneId ? state.zones.get(zoneId) : undefined;
  if (!zoneId || !z) return;
  const d = decideZoneEntry({
    role: av.role,
    privacy: z.privacy,
    hasZoneAccess: av.zoneAccess.has(zoneId),
    locked: false,
    admitted: hasPass(av, zoneId, now),
    liveInvitedOnlyMeetup: false,
    isLiveMeetupInvitee: false,
  });
  if (d.allow) return;
  exitZone(state, av, now, r);
  const pos = pickPosition(state, { role: av.role, zoneAccess: [...av.zoneAccess], savedPosition: null });
  av.x = pos.x;
  av.y = pos.y;
  clearInputs(av);
}

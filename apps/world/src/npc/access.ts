import { decideZoneEntry } from "@xom/core/rules/zone";
import { footTx, footTy, type SpaceSim } from "@xom/core/sim";
import type { ServerMessage } from "@xom/protocol/realtime";

type Snapshot = Extract<ServerMessage, { type: "space:snapshot" }>;

export function createNpcAccess(
  sim: SpaceSim,
  clock: () => number,
  busyZones: ReadonlySet<string>,
  profile?: Snapshot,
) {
  const { map } = sim;
  const meetings = new Map<string, string>();
  const deniedUntil = new Map<string, number>();

  function entry(id: string) {
    const zone = sim.zoneState(id);
    if (!zone) return { allow: false, reason: "private" } as const;
    if (map.areas.some((area) => area.areaKey === zone.mapKey && !area.unlocked))
      return { allow: false, reason: "locked" } as const;
    if (busyZones.has(id) || meetings.has(id) || (deniedUntil.get(id) ?? 0) > clock())
      return { allow: false, reason: "reserved" } as const;
    const decision = decideZoneEntry({
      role: profile?.self.role ?? "member",
      privacy: zone.privacy,
      hasZoneAccess: profile?.zoneAccess?.includes(id) ?? false,
      locked: zone.locked,
      admitted: false,
      liveInvitedOnlyMeetup: false,
      isLiveMeetupInvitee: false,
    });
    if (decision.allow) return { allow: true } as const;
    return {
      allow: false,
      reason: decision.reason === "meetup_invited_only" ? "reserved" : decision.reason,
    } as const;
  }

  function canVisit(point: { x: number; y: number }) {
    const x = footTx(point.x);
    const y = footTy(point.y);
    const id = map.zoneIdAt(x, y);
    return !map.isBlockedTile(x, y, map.topElevationAt(point.x, point.y - 1)) && (!id || entry(id).allow);
  }

  function update(message: ServerMessage) {
    switch (message.type) {
      case "space:snapshot":
        meetings.clear();
        for (const zone of message.zones)
          if (zone.activeMeetupId) meetings.set(zone.zoneId, zone.activeMeetupId);
        return true;
      case "meetup:started":
        if (message.meetup.zoneId) meetings.set(message.meetup.zoneId, message.meetup.meetupId);
        return true;
      case "meetup:ended":
        if (message.zoneId && meetings.get(message.zoneId) === message.meetupId)
          meetings.delete(message.zoneId);
        return false;
      case "zone:blocked":
        deniedUntil.set(message.zoneId, clock() + 30000);
        return true;
      case "zone:unlocked":
      case "zone:configured":
      case "zone:locked":
        deniedUntil.delete(message.zoneId);
        return true;
      default:
        return false;
    }
  }
  if (profile) update(profile);
  return { entry, canVisit, update };
}

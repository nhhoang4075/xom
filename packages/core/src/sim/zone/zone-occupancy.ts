import { can } from "#src/rules/permissions.ts";
import { lockSurvives } from "#src/rules/zone.ts";
import { zoneAtFoot } from "#src/sim/movement.ts";
import { toUser } from "#src/sim/space/sim-replies.ts";
import type { Avatar, EntryVia, SimResult, SimState } from "#src/sim/space/sim-types.ts";
import { type ChatHistoryState, zoneHistory } from "./zone-chat.ts";
import { entryDecision, hasPass, type ZoneEntryState } from "./zone-entry.ts";
import { cancelKnocksOf, type KnockResolveState, pendingKnockUserIds } from "./zone-knock.ts";
import { meetupGuestOf, syncMeetupActivity } from "./zone-meetups.ts";

export type OccupancyState = ZoneEntryState &
  KnockResolveState &
  ChatHistoryState &
  Pick<SimState, "avatars" | "occupants" | "activeMeetups" | "dirtyPresence">;

export function syncZone(state: OccupancyState, av: Avatar, now: number, r: SimResult): void {
  const target = zoneAtFoot(state.map, av.x, av.y);
  if (target === av.zoneId) return;
  if (target) {
    const d = entryDecision(state, av, target, now);
    if (!d.allow) return;
  }
  if (av.zoneId) exitZone(state, av, now, r);
  if (target) enterZone(state, av, target, now, r);
}

export function exitZone(state: OccupancyState, av: Avatar, now: number, r: SimResult): void {
  const zoneId = av.zoneId;
  if (!zoneId) return;
  state.occupants.get(zoneId)?.delete(av.userId);
  av.zoneId = null;
  av.passes.delete(zoneId);
  syncMeetupActivity(state, av.userId, null);
  r.out.push({ to: { kind: "space" }, message: { type: "zone:left", zoneId, userId: av.userId, t: now } });
  r.facts.push({ kind: "zone_left", userId: av.userId, zoneId, t: now });
  unlockIfNeeded(state, zoneId, now, r);
}

function enterZone(state: OccupancyState, av: Avatar, zoneId: string, now: number, r: SimResult): void {
  const z = state.zones.get(zoneId);
  if (!z) return;
  const via = entryVia(state, av, zoneId, z.locked, now);
  state.occupants.get(zoneId)?.add(av.userId);
  av.zoneId = zoneId;
  syncMeetupActivity(state, av.userId, zoneId);
  r.out.push({
    to: { kind: "space", except: av.userId },
    message: { type: "zone:entered", zoneId, userId: av.userId, via, t: now },
  });
  r.out.push({
    to: toUser(av.userId),
    message: {
      type: "zone:entered",
      zoneId,
      userId: av.userId,
      via,
      t: now,
      context: {
        zoneRhythm: null,
        shelf: null,
        activeMeetup: state.activeMeetups.find((m) => m.zoneId === zoneId) ?? null,
        pendingKnockUserIds: pendingKnockUserIds(state, zoneId),
      },
    },
  });
  r.out.push({
    to: toUser(av.userId),
    message: { type: "chat:history", channel: "zone", zoneId, chatMessages: zoneHistory(state, zoneId, now) },
  });
  r.facts.push({ kind: "zone_entered", userId: av.userId, zoneId, via, t: now });
}

function entryVia(state: OccupancyState, av: Avatar, zoneId: string, locked: boolean, now: number): EntryVia {
  const meetup = meetupGuestOf(state, zoneId, av.userId);
  if (meetup.isGuest && (locked || meetup.invitedOnly)) return "meetup_guest";
  if (locked && hasPass(av, zoneId, now)) return "knock";
  return "walk";
}

export function unlockZonesWithoutUnlockers(state: OccupancyState, now: number, r: SimResult): void {
  for (const zoneId of state.zones.keys()) unlockIfNeeded(state, zoneId, now, r);
}

function unlockIfNeeded(state: OccupancyState, zoneId: string, now: number, r: SimResult): void {
  const z = state.zones.get(zoneId);
  if (!z?.locked) return;
  const occupants = state.occupants.get(zoneId) ?? new Set<string>();
  let reason: "emptied" | "no_unlocker" = "emptied";
  if (lockSurvives(occupants.size)) {
    const hasUnlocker = [...occupants].some((userId) => {
      const av = state.avatars.get(userId);
      return (
        av !== undefined &&
        can(av.role, "zone.unlock", { isVisitor: av.isVisitor, inZone: true, zonePrivacy: z.privacy })
      );
    });
    if (hasUnlocker) return;
    reason = "no_unlocker";
  }
  z.locked = false;
  z.lockedBy = null;
  r.out.push({
    to: { kind: "space" },
    message: { type: "zone:unlocked", zoneId, byUserId: null, reason, t: now },
  });
  cancelKnocksOf(state, zoneId, null, now, r);
}

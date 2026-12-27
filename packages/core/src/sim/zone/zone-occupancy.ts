import { can } from "#src/rules/permissions.ts";
import { lockSurvives } from "#src/rules/zone.ts";
import { zoneAtFoot } from "#src/sim/movement.ts";
import { onEnterZoneRecording } from "#src/sim/recorder/recorder-ask.ts";
import { noteRecordingZoneExit } from "#src/sim/recorder/recorder-flow.ts";
import { toUser } from "#src/sim/space/sim-replies.ts";
import type { Avatar, EntryVia, SimResult, SimState } from "#src/sim/space/sim-types.ts";
import { type ChatHistoryState, zoneHistory } from "./zone-chat.ts";
import { entryDecision, hasPass, type ZoneEntryState } from "./zone-entry.ts";
import { cancelKnocksOf, type KnockResolveState, pendingKnockUserIds } from "./zone-knock.ts";
import { liveReservation, meetupSeenBy } from "./zone-meetup.ts";
import { onEnterZoneRhythm, onExitZoneRhythm, type ZoneRhythmState, zoneRhythmDto } from "./zone-rhythm.ts";

export type OccupancyState = ZoneEntryState &
  KnockResolveState &
  ChatHistoryState &
  ZoneRhythmState &
  Pick<SimState, "avatars" | "occupants" | "activeMeetups" | "recordings">;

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
  r.out.push({ to: { kind: "space" }, message: { type: "zone:left", zoneId, userId: av.userId, t: now } });
  if (av.npc) return;
  noteRecordingZoneExit(state, zoneId, av.userId);
  r.facts.push({ kind: "zone_left", userId: av.userId, zoneId, t: now });
  onExitZoneRhythm(state, av.userId, zoneId, now, r);
  unlockIfNeeded(state, zoneId, now, r);
}

function enterZone(state: OccupancyState, av: Avatar, zoneId: string, now: number, r: SimResult): void {
  const z = state.zones.get(zoneId);
  if (!z) return;
  const invitee = liveReservation(state, zoneId, now)?.allowedUserIds.has(av.userId) ?? false;
  const via: EntryVia = invitee ? "meetup_guest" : z.locked && hasPass(av, zoneId, now) ? "knock" : "walk";
  if (!av.npc) state.occupants.get(zoneId)?.add(av.userId);
  av.zoneId = zoneId;
  if (!av.npc) onEnterZoneRhythm(state, zoneId, now, r);
  r.out.push({
    to: { kind: "space", except: av.userId },
    message: { type: "zone:entered", zoneId, userId: av.userId, via, t: now },
  });
  if (av.npc) return;
  const activeMeetup = state.activeMeetups.find((m) => m.meetup.zoneId === zoneId);
  r.out.push({
    to: toUser(av.userId),
    message: {
      type: "zone:entered",
      zoneId,
      userId: av.userId,
      via,
      t: now,
      context: {
        zoneRhythm: zoneRhythmDto(state, zoneId),
        shelf: null,
        activeMeetup: activeMeetup ? meetupSeenBy(activeMeetup, av) : null,
        pendingKnockUserIds: pendingKnockUserIds(state, zoneId),
      },
    },
  });
  r.out.push({
    to: toUser(av.userId),
    message: { type: "chat:history", channel: "zone", zoneId, chatMessages: zoneHistory(state, zoneId, now) },
  });
  r.facts.push({ kind: "zone_entered", userId: av.userId, zoneId, via, t: now });
  onEnterZoneRecording(state, av, zoneId, now, r);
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

import { lockSurvives } from "#src/rules/zone.ts";
import { zoneAtFoot } from "#src/sim/movement.ts";
import { toUser } from "#src/sim/space/sim-replies.ts";
import type { Avatar, EntryVia, SimResult, SimState } from "#src/sim/space/sim-types.ts";
import { type ChatHistoryState, zoneHistory } from "./zone-chat.ts";
import { entryDecision, hasPass, type ZoneEntryState } from "./zone-entry.ts";
import { cancelKnocksOf, type KnockResolveState, pendingKnockUserIds } from "./zone-knock.ts";

export type OccupancyState = ZoneEntryState &
  KnockResolveState &
  ChatHistoryState &
  Pick<SimState, "occupants" | "activeMeetups">;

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
  r.facts.push({ kind: "zone_left", userId: av.userId, zoneId, t: now });
  unlockIfEmpty(state, zoneId, now, r);
}

function enterZone(state: OccupancyState, av: Avatar, zoneId: string, now: number, r: SimResult): void {
  const z = state.zones.get(zoneId);
  if (!z) return;
  const staff = av.role === "owner" || av.role === "admin";
  const via: EntryVia = !z.locked ? "walk" : staff ? "admin" : hasPass(av, zoneId, now) ? "knock" : "walk";
  state.occupants.get(zoneId)?.add(av.userId);
  av.zoneId = zoneId;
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

function unlockIfEmpty(state: OccupancyState, zoneId: string, now: number, r: SimResult): void {
  const z = state.zones.get(zoneId);
  if (!z?.locked) return;
  if (lockSurvives(state.occupants.get(zoneId)?.size ?? 0)) return;
  z.locked = false;
  z.lockedBy = null;
  r.out.push({
    to: { kind: "space" },
    message: { type: "zone:unlocked", zoneId, byUserId: null, reason: "emptied", t: now },
  });
  cancelKnocksOf(state, zoneId, null, now, r);
}

import { canKnock as knockAllowed } from "#src/rules/zone.ts";
import { pushedDoorZones } from "#src/sim/door/door-push.ts";
import { type BlockReason, stepPosition } from "#src/sim/movement.ts";
import { offerRecording } from "#src/sim/recorder/recorder-ask.ts";
import { toUser } from "#src/sim/space/sim-replies.ts";
import {
  type Avatar,
  type SimResult,
  type SimState,
  ZONE_BLOCKED_INTERVAL_MS,
} from "#src/sim/space/sim-types.ts";
import { entryVerdict, standContext, type ZoneEntryState } from "#src/sim/zone/zone-entry.ts";

export type StepState = ZoneEntryState & Pick<SimState, "avatars" | "activeKnocks" | "knockHistory">;

export function stepAvatar(state: StepState, av: Avatar, now: number, r: SimResult): void {
  av.moving = false;
  if (av.graceUntil !== null) return;
  const res = stepPosition(standContext(state, av, now), av, av.intent);
  av.x = res.x;
  av.y = res.y;
  av.elevation = res.elevation;
  av.moving = res.moving;
  for (const b of res.blocked) notifyBlocked(state, av, b.zoneId, b.reason, now, r);
  for (const zoneId of pushedDoorZones(state.map, av, av.intent)) {
    if (zoneId === av.zoneId) continue;
    const verdict = entryVerdict(state, av, zoneId, now);
    if (!verdict.allow) notifyBlocked(state, av, zoneId, verdict.reason, now, r);
  }
}

function notifyBlocked(
  state: StepState,
  av: Avatar,
  zoneId: string,
  reason: BlockReason,
  now: number,
  r: SimResult,
): void {
  const last = av.blockedAt.get(zoneId);
  if (last !== undefined && now - last < ZONE_BLOCKED_INTERVAL_MS) return;
  av.blockedAt.set(zoneId, now);
  const key = `${zoneId}|${av.userId}`;
  const canKnockNow =
    reason === "locked" &&
    !state.activeKnocks.has(key) &&
    knockAllowed(state.knockHistory.get(key) ?? [], now).ok;
  r.out.push({
    to: toUser(av.userId),
    message: { type: "zone:blocked", zoneId, reason, canKnock: canKnockNow, t: now },
  });
  if (reason === "recording") offerRecording(state, av.userId, zoneId, now, r);
}

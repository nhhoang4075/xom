import { can } from "#src/rules/permissions.ts";
import { isLockableZone } from "#src/rules/zone.ts";
import { ack, emptyResult, reject } from "#src/sim/space/sim-replies.ts";
import type { SimResult, SimState } from "#src/sim/space/sim-types.ts";
import { cancelKnocksOf, type KnockResolveState } from "./zone-knock.ts";

export type LockState = KnockResolveState & Pick<SimState, "zones">;

export function lockZone(state: LockState, userId: string, clientMsgId: string, now: number): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  const ref = "zone:lock";
  if (!av) return reject(r, userId, ref, { code: "not_joined" }, clientMsgId);
  const z = av.zoneId ? state.zones.get(av.zoneId) : undefined;
  if (!z) return reject(r, userId, ref, { code: "not_in_zone" }, clientMsgId);
  if (
    !can(av.role, "zone.lock", {
      isVisitor: av.isVisitor,
      inZone: true,
      zonePrivacy: z.privacy,
      zoneLockable: isLockableZone(z.mapKey),
    })
  )
    return reject(r, userId, ref, { code: "forbidden" }, clientMsgId);
  if (z.locked) return reject(r, userId, ref, { code: "conflict", detail: "already_locked" }, clientMsgId);
  z.locked = true;
  z.lockedBy = userId;
  r.out.push({
    to: { kind: "space" },
    message: { type: "zone:locked", zoneId: z.zoneId, byUserId: userId, t: now },
  });
  return ack(r, userId, clientMsgId, now);
}

export function unlockZone(
  state: LockState,
  userId: string,
  clientMsgId: string,
  now: number,
  targetZoneId?: string,
): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  const ref = "zone:unlock";
  if (!av) return reject(r, userId, ref, { code: "not_joined" }, clientMsgId);
  const zoneId = targetZoneId ?? av.zoneId;
  const z = zoneId ? state.zones.get(zoneId) : undefined;
  if (!z)
    return reject(
      r,
      userId,
      ref,
      { code: targetZoneId !== undefined ? "not_found" : "not_in_zone" },
      clientMsgId,
    );
  const inZone = av.zoneId === z.zoneId;
  if (!can(av.role, "zone.unlock", { isVisitor: av.isVisitor, inZone, zonePrivacy: z.privacy }))
    return reject(r, userId, ref, { code: "forbidden" }, clientMsgId);
  if (!z.locked) return reject(r, userId, ref, { code: "conflict", detail: "not_locked" }, clientMsgId);
  z.locked = false;
  z.lockedBy = null;
  r.out.push({
    to: { kind: "space" },
    message: { type: "zone:unlocked", zoneId: z.zoneId, byUserId: userId, reason: "manual", t: now },
  });
  cancelKnocksOf(state, z.zoneId, userId, now, r);
  return ack(r, userId, clientMsgId, now);
}

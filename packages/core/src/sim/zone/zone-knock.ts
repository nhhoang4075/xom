import { can } from "#src/rules/permissions.ts";
import {
  KNOCK_ADMIT_TTL_MS,
  KNOCK_WINDOW_MS,
  type KnockOutcome,
  canKnock as knockAllowed,
  knockExpiresAt,
  knockStatus,
} from "#src/rules/zone.ts";
import { ack, emptyResult, reject } from "#src/sim/space/sim-replies.ts";
import {
  KNOCK_CANCEL_DISTANCE_PX,
  KNOCK_MAX_DISTANCE_PX,
  type KnockRec,
  type SimResult,
  type SimState,
  type Target,
} from "#src/sim/space/sim-types.ts";

export type KnockResolveState = Pick<SimState, "avatars" | "occupants" | "activeKnocks">;

export type KnockState = KnockResolveState & Pick<SimState, "map" | "zones" | "knockHistory">;

export function pendingKnockUserIds(state: Pick<SimState, "activeKnocks">, zoneId: string): string[] {
  const ids: string[] = [];
  for (const k of state.activeKnocks.values()) if (k.zoneId === zoneId) ids.push(k.userId);
  return ids;
}

export function knock(
  state: KnockState,
  userId: string,
  m: { clientMsgId: string; zoneId: string },
  now: number,
): SimResult {
  const r = emptyResult();
  const ref = "zone:knock";
  const av = state.avatars.get(userId);
  if (!av) return reject(r, userId, ref, { code: "not_joined" }, m.clientMsgId);
  const z = state.zones.get(m.zoneId);
  if (!z) return reject(r, userId, ref, { code: "not_found" }, m.clientMsgId);
  if (!can(av.role, "zone.knock", { isVisitor: av.isVisitor, inZone: av.zoneId === z.zoneId }))
    return reject(r, userId, ref, { code: "forbidden", detail: "already_inside" }, m.clientMsgId);
  if (z.privacy === "private") return reject(r, userId, ref, { code: "zone_private" }, m.clientMsgId);
  if (!z.locked) return reject(r, userId, ref, { code: "conflict", detail: "not_locked" }, m.clientMsgId);
  if (state.map.distanceToZonePx(z.zoneId, av.x, av.y) > KNOCK_MAX_DISTANCE_PX)
    return reject(r, userId, ref, { code: "forbidden", detail: "too_far" }, m.clientMsgId);

  const key = `${z.zoneId}|${userId}`;
  const pending = state.activeKnocks.get(key);
  if (pending && knockStatus(pending, now) === "pending")
    return reject(r, userId, ref, { code: "knock_pending" }, m.clientMsgId);
  const history = (state.knockHistory.get(key) ?? []).filter((k) => now - k.createdAt < KNOCK_WINDOW_MS);
  const verdict = knockAllowed(history, now);
  if (!verdict.ok)
    return reject(
      r,
      userId,
      ref,
      { code: "rate_limited", retryAfterMs: Math.max(0, verdict.retryAt - now) },
      m.clientMsgId,
    );

  const rec: KnockRec = {
    createdAt: now,
    outcome: null,
    resolvedAt: null,
    zoneId: z.zoneId,
    userId,
    displayName: av.displayName,
    passUntil: null,
  };
  history.push(rec);
  state.knockHistory.set(key, history);
  state.activeKnocks.set(key, rec);
  r.out.push({
    to: zoneAudience(state, z.zoneId, userId),
    message: {
      type: "zone:knocked",
      zoneId: z.zoneId,
      userId,
      displayName: av.displayName,
      expiresAt: knockExpiresAt(now),
      t: now,
    },
  });
  return ack(r, userId, m.clientMsgId, now);
}

export function cancelKnock(
  state: KnockResolveState,
  userId: string,
  zoneId: string,
  now: number,
): SimResult {
  const r = emptyResult();
  const rec = state.activeKnocks.get(`${zoneId}|${userId}`);
  if (rec) resolveKnock(state, rec, "cancelled", null, now, r);
  return r;
}

export function answerKnock(
  state: KnockResolveState,
  userId: string,
  m: { clientMsgId: string; userId: string; accept: boolean },
  now: number,
): SimResult {
  const r = emptyResult();
  const ref = "zone:answer";
  const av = state.avatars.get(userId);
  if (!av) return reject(r, userId, ref, { code: "not_joined" }, m.clientMsgId);
  if (!av.zoneId) return reject(r, userId, ref, { code: "not_in_zone" }, m.clientMsgId);
  if (!can(av.role, "zone.answer_knock", { isVisitor: av.isVisitor, inZone: true }))
    return reject(r, userId, ref, { code: "forbidden" }, m.clientMsgId);
  const rec = state.activeKnocks.get(`${av.zoneId}|${m.userId}`);
  if (!rec) return reject(r, userId, ref, { code: "conflict", detail: "no_pending_knock" }, m.clientMsgId);
  if (knockStatus(rec, now) !== "pending") {
    resolveKnock(state, rec, "expired", null, knockExpiresAt(rec.createdAt), r);
    return reject(r, userId, ref, { code: "conflict", detail: "expired" }, m.clientMsgId);
  }
  resolveKnock(state, rec, m.accept ? "accepted" : "declined", userId, now, r);
  return ack(r, userId, m.clientMsgId, now);
}

function resolveKnock(
  state: KnockResolveState,
  rec: KnockRec,
  outcome: KnockOutcome,
  byUserId: string | null,
  now: number,
  r: SimResult,
): void {
  rec.outcome = outcome;
  rec.resolvedAt = now;
  if (outcome === "accepted") {
    rec.passUntil = now + KNOCK_ADMIT_TTL_MS;
    state.avatars.get(rec.userId)?.passes.set(rec.zoneId, rec.passUntil);
  }
  state.activeKnocks.delete(`${rec.zoneId}|${rec.userId}`);
  r.out.push({
    to: zoneAudience(state, rec.zoneId, rec.userId),
    message: {
      type: "zone:knock_answered",
      zoneId: rec.zoneId,
      userId: rec.userId,
      outcome,
      byUserId,
      passUntil: rec.passUntil,
      t: now,
    },
  });
}

export function cancelKnocksOf(
  state: KnockResolveState,
  zoneId: string,
  byUserId: string | null,
  now: number,
  r: SimResult,
): void {
  for (const rec of [...state.activeKnocks.values()])
    if (rec.zoneId === zoneId) resolveKnock(state, rec, "cancelled", byUserId, now, r);
}

export function cancelKnocksBy(state: KnockResolveState, userId: string, now: number, r: SimResult): void {
  for (const rec of [...state.activeKnocks.values()])
    if (rec.userId === userId) resolveKnock(state, rec, "cancelled", null, now, r);
}

export function expireKnocks(state: KnockResolveState, now: number, r: SimResult): void {
  for (const rec of [...state.activeKnocks.values()])
    if (knockStatus(rec, now) === "expired")
      resolveKnock(state, rec, "expired", null, knockExpiresAt(rec.createdAt), r);
  for (const av of state.avatars.values())
    for (const [zoneId, until] of av.passes)
      if (av.zoneId !== zoneId && now >= until) av.passes.delete(zoneId);
}

export function cancelFarKnocks(
  state: KnockResolveState & Pick<SimState, "map">,
  now: number,
  r: SimResult,
): void {
  for (const rec of [...state.activeKnocks.values()]) {
    const av = state.avatars.get(rec.userId);
    if (!av || state.map.distanceToZonePx(rec.zoneId, av.x, av.y) > KNOCK_CANCEL_DISTANCE_PX)
      resolveKnock(state, rec, "cancelled", null, now, r);
  }
}

function zoneAudience(state: Pick<SimState, "occupants">, zoneId: string, extraUserId: string): Target {
  const ids = new Set(state.occupants.get(zoneId) ?? []);
  ids.add(extraUserId);
  return { kind: "users", userIds: [...ids] };
}

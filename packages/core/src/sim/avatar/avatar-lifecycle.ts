import type { ServerMessage } from "@xom/protocol/realtime";
import { idleIntent } from "#src/sim/movement.ts";
import { emptyResult, toUser } from "#src/sim/space/sim-replies.ts";
import {
  type Avatar,
  GRACE_MS,
  type JoinParams,
  type SimResult,
  type SimState,
} from "#src/sim/space/sim-types.ts";
import { buildSnapshot, type SnapshotState, toAvatarDto } from "#src/sim/space/space-snapshot.ts";
import { allocShortId, pickPosition } from "#src/sim/space/spawn-position.ts";
import { type AccessState, enforceZoneAccess } from "#src/sim/zone/zone-access.ts";
import { pruneChatRate } from "#src/sim/zone/zone-chat.ts";
import { cancelKnocksBy } from "#src/sim/zone/zone-knock.ts";
import { exitZone, syncZone } from "#src/sim/zone/zone-occupancy.ts";
import { clearInputs } from "./avatar-inputs.ts";
import { type PresenceStore, setPresenceState } from "./avatar-presence.ts";

export type LifecycleState = AccessState &
  PresenceStore &
  SnapshotState &
  Pick<SimState, "nextShortId" | "freedShortIds" | "chatSentAt">;

export function join(state: LifecycleState, p: JoinParams, now: number): SimResult {
  const r = emptyResult();
  const existing = state.avatars.get(p.userId);
  if (existing) {
    const resumed = true;
    if (existing.graceUntil !== null) {
      existing.graceUntil = null;
      setPresenceState(state, existing, existing.presenceBeforeGrace);
    }
    clearInputs(existing);
    existing.lateInputs = 0;
    existing.look = p.look;
    existing.role = p.role;
    existing.isVisitor = p.isVisitor ?? false;
    existing.zoneAccess = new Set(p.zoneAccess ?? []);
    existing.focusSession = p.focusSession ?? null;
    enforceZoneAccess(state, existing, now, r);
    r.out.push({
      to: toUser(p.userId),
      message: buildSnapshot(state, p.userId, now, resumed) as ServerMessage,
    });
    return r;
  }

  const pos = pickPosition(state, p);
  const av: Avatar = {
    userId: p.userId,
    shortId: allocShortId(state),
    handle: p.handle,
    displayName: p.displayName,
    look: p.look,
    role: p.role,
    isVisitor: p.isVisitor ?? false,
    x: pos.x,
    y: pos.y,
    dir: "down",
    moving: false,
    presence: { state: "online", activity: null },
    zoneId: null,
    intent: idleIntent(),
    inputs: new Map(),
    lateInputs: 0,
    minSlackMs: null,
    graceUntil: null,
    presenceBeforeGrace: "online",
    zoneAccess: new Set(p.zoneAccess ?? []),
    passes: new Map(),
    blockedAt: new Map(),
    focusSession: p.focusSession ?? null,
    sent: { x: 0, y: 0, state: 0 },
  };
  av.sent = { x: Math.round(av.x), y: Math.round(av.y), state: 0 };
  state.avatars.set(av.userId, av);

  r.out.push({
    to: toUser(av.userId),
    message: buildSnapshot(state, av.userId, now, false) as ServerMessage,
  });
  r.out.push({
    to: { kind: "space", except: av.userId },
    message: { type: "avatar:joined", avatar: toAvatarDto(av), t: now },
  });
  syncZone(state, av, now, r);
  return r;
}

export function leave(state: LifecycleState, userId: string, now: number): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av) return r;
  removeAvatar(state, av, now, r);
  return r;
}

export function disconnect(state: PresenceStore, userId: string, now: number): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av || av.graceUntil !== null) return r;
  av.presenceBeforeGrace = av.presence.state === "away" ? "online" : av.presence.state;
  av.graceUntil = now + GRACE_MS;
  clearInputs(av);
  setPresenceState(state, av, "away");
  return r;
}

export function removeAvatar(state: LifecycleState, av: Avatar, now: number, r: SimResult): void {
  cancelKnocksBy(state, av.userId, now, r);
  exitZone(state, av, now, r);
  state.avatars.delete(av.userId);
  state.dirtyPresence.delete(av.userId);
  state.freedShortIds.push(av.shortId);
  pruneChatRate(state, av.userId, now);
  r.out.push({
    to: { kind: "space", except: av.userId },
    message: { type: "avatar:left", userId: av.userId, shortId: av.shortId, t: now },
  });
}

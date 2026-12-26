import type { ServerMessage } from "@xom/protocol/realtime";
import {
  disconnectFocus,
  endFocusOnLeave,
  type FocusSimState,
  reconnectFocus,
} from "#src/sim/focus/sim-focus.ts";
import { idleIntent } from "#src/sim/movement.ts";
import { onResumeRecording } from "#src/sim/recorder/recorder-ask.ts";
import { emptyResult, toUser } from "#src/sim/space/sim-replies.ts";
import {
  type Avatar,
  GRACE_MS,
  type JoinParams,
  type SimResult,
  type SimState,
} from "#src/sim/space/sim-types.ts";
import { buildSnapshot, type SnapshotState, toAvatarDto } from "#src/sim/space/space-snapshot.ts";
import { allocShortId, joinPosition, type SpawnState } from "#src/sim/space/spawn-position.ts";
import { pruneChatRate } from "#src/sim/zone/zone-chat.ts";
import { cancelKnocksBy } from "#src/sim/zone/zone-knock.ts";
import { exitZone, type OccupancyState, syncZone } from "#src/sim/zone/zone-occupancy.ts";
import { clearInputs } from "./avatar-inputs.ts";
import { type PresenceStore, setPresenceState, setPublishing } from "./avatar-presence.ts";

export type LifecycleState = OccupancyState &
  SpawnState &
  PresenceStore &
  SnapshotState &
  FocusSimState &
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
    existing.showFocusing = p.showFocusing ?? true;
    existing.isVisitor = p.isVisitor ?? false;
    existing.zoneAccess = new Set(p.zoneAccess ?? []);
    if (state.focusTrackers.has(p.userId)) {
      reconnectFocus(state, p.userId, now, r);
    } else {
      existing.focusSession = p.focusSession ?? null;
    }
    r.out.push({
      to: toUser(p.userId),
      message: buildSnapshot(state, p.userId, now, resumed) as ServerMessage,
    });
    onResumeRecording(state, existing, now, r);
    return r;
  }

  const pos = joinPosition(state, p, now);
  const av: Avatar = {
    userId: p.userId,
    shortId: allocShortId(state),
    handle: p.handle,
    displayName: p.displayName,
    look: p.look,
    role: p.role,
    npc: p.npc,
    showFocusing: p.showFocusing ?? true,
    isVisitor: p.isVisitor ?? false,
    x: pos.x,
    y: pos.y,
    elevation: pos.elevation,
    dir: "down",
    moving: false,
    presence: { state: "online", activity: null },
    publishing: false,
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
    sent: { x: 0, y: 0, elevation: 0, state: 0 },
  };
  av.sent = { x: Math.round(av.x), y: Math.round(av.y), elevation: av.elevation, state: 0 };
  state.avatars.set(av.userId, av);
  if (state.focusTrackers.has(av.userId)) reconnectFocus(state, av.userId, now, r);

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
  endFocusOnLeave(state, userId, now, r, "disconnected");
  const av = state.avatars.get(userId);
  if (!av) return r;
  removeAvatar(state, av, now, r);
  return r;
}

export function disconnect(state: LifecycleState, userId: string, now: number): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av || av.graceUntil !== null) return r;
  av.presenceBeforeGrace = av.presence.state === "away" ? "online" : av.presence.state;
  av.graceUntil = now + GRACE_MS;
  clearInputs(av);
  setPresenceState(state, av, "away");
  r.out.push(...setPublishing(state, userId, false, now).out);
  disconnectFocus(state, userId, now, r);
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

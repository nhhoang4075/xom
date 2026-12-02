import { DIRS } from "@xom/protocol/enums";
import { type ClientMessage, PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol/realtime";
import { CHAT, chatAllowed } from "#src/rules/limits.ts";
import { can } from "#src/rules/permissions.ts";
import {
  decideZoneEntry,
  KNOCK_ADMIT_TTL_MS,
  KNOCK_WINDOW_MS,
  type Knock,
  type KnockOutcome,
  canKnock as knockAllowed,
  knockExpiresAt,
  knockStatus,
  lockSurvives,
  type Role,
} from "#src/rules/zone.ts";
import { builtInDoorGates, type DoorGate, type DoorHooks } from "./door-gates.ts";
import { createMap, type MapData, type MapZoneData, type SimMap, TILE_PX, type ZoneMode } from "./map.ts";
import {
  advanceIntent,
  type BlockReason,
  canStand,
  type EntryVerdict,
  footTx,
  footTy,
  type IntentState,
  idleIntent,
  MAX_INPUT_AHEAD_TICKS,
  type MoveCommand,
  type StandContext,
  stepPosition,
  syncDoors,
  TICK_MS,
  zoneAtFoot,
} from "./movement.ts";

export const GRACE_MS = 30_000;
export const KNOCK_MAX_DISTANCE_PX = 2 * TILE_PX;
export const KNOCK_CANCEL_DISTANCE_PX = 4 * TILE_PX;
export const ZONE_BLOCKED_INTERVAL_MS = 2_000;
export const SPAWN_JITTER_TILES = 2;
export const PROXIMITY_ON_TILES = 3;
export const PROXIMITY_OFF_TILES = 3.6;

type Msg<T extends ServerMessage["type"]> = Extract<ServerMessage, { type: T }>;
type ErrorCode = Msg<"message:rejected">["code"];
type Presence = Msg<"presence:changed">["presence"];
type PresenceStateValue = Presence["state"];
type Activity = Presence["activity"];
type ChatMessage = Msg<"chat:message">["chatMessage"];
type Look = Msg<"avatar:joined">["avatar"]["look"];
type Dir = Msg<"avatar:joined">["avatar"]["dir"];
type EntryVia = Msg<"zone:entered">["via"];

export type SimServerMessage = ServerMessage;

export type Target = { kind: "space"; except?: string } | { kind: "users"; userIds: readonly string[] };

export interface Outgoing {
  to: Target;
  message: ServerMessage;
}

export type SimFact =
  | { kind: "zone_entered"; userId: string; zoneId: string; via: EntryVia; t: number }
  | { kind: "zone_left"; userId: string; zoneId: string; t: number }
  | { kind: "chat_sent"; chatMessage: ChatMessage };

export interface SimResult {
  out: Outgoing[];
  facts: SimFact[];
}

export interface SpaceSimOptions {
  spaceId: string;
  map: MapData;
  newId: () => string;
  random: () => number;
  spaceLevel?: 1 | 2 | 3 | 4;
  spaceItems?: Msg<"space:snapshot">["spaceItems"];
  activeMeetups?: Msg<"space:snapshot">["activeMeetups"];
  doorGates?: readonly DoorGate<DoorAvatar>[];
  doorHooks?: DoorHooks;
}

export interface JoinParams {
  userId: string;
  handle: string;
  displayName: string;
  look: Look;
  role: Role;
  isVisitor?: boolean;
  zoneAccess?: readonly string[];
  savedPosition?: { x: number; y: number } | null;
  focusSession?: Msg<"space:snapshot">["self"]["focusSession"];
}

export interface ZoneRuntime {
  zoneId: string;
  mapKey: string;
  name: string;
  privacy: MapZoneData["privacy"];
  mode: ZoneMode;
  locked: boolean;
  lockedBy: string | null;
}

export interface MoveInput extends MoveCommand {
  tick: number;
  dir?: Dir;
}

interface BufferedInput extends MoveCommand {
  dir?: Dir;
  slackMs: number;
}

export interface InputStats {
  tick: number;
  late: number;
  slackMs?: number;
}

interface Avatar {
  userId: string;
  shortId: number;
  handle: string;
  displayName: string;
  look: Look;
  role: Role;
  isVisitor: boolean;
  x: number;
  y: number;
  dir: Dir;
  moving: boolean;
  presence: Presence;
  zoneId: string | null;
  intent: IntentState;
  inputs: Map<number, BufferedInput>;
  lateInputs: number;
  minSlackMs: number | null;
  graceUntil: number | null;
  presenceBeforeGrace: PresenceStateValue;
  zoneAccess: Set<string>;
  passes: Map<string, number>;
  blockedAt: Map<string, number>;
  focusSession: Msg<"space:snapshot">["self"]["focusSession"];
  sent: { x: number; y: number; state: number };
}

interface KnockRec extends Knock {
  zoneId: string;
  userId: string;
  displayName: string;
  passUntil: number | null;
}

type Reject = { code: ErrorCode; detail?: string; retryAfterMs?: number };

type SpawnParams = Pick<JoinParams, "role" | "zoneAccess" | "savedPosition">;

type Subject = Pick<Avatar, "role" | "zoneId" | "zoneAccess" | "passes">;

export type DoorAvatar = Pick<Avatar, "userId" | "x" | "y" | "zoneId" | "role" | "zoneAccess" | "passes">;

const emptyResult = (): SimResult => ({ out: [], facts: [] });
const toUser = (userId: string): Target => ({ kind: "users", userIds: [userId] });
const dirIndex = (d: Dir) => DIRS.indexOf(d);

function dirFromInput(dx: number, dy: number, fallback: Dir): Dir {
  if (dx < 0) return "left";
  if (dx > 0) return "right";
  if (dy < 0) return "up";
  if (dy > 0) return "down";
  return fallback;
}

export class SpaceSim {
  readonly spaceId: string;
  readonly map: SimMap;
  private readonly newId: () => string;
  private readonly random: () => number;
  private spaceLevel: 1 | 2 | 3 | 4;
  private spaceItems: Msg<"space:snapshot">["spaceItems"];
  private activeMeetups: Msg<"space:snapshot">["activeMeetups"];

  private tickNo = 0;
  private lastTickAt: number | null = null;
  private readonly avatars = new Map<string, Avatar>();
  private readonly freedShortIds: number[] = [];
  private nextShortId = 0;
  private readonly zones = new Map<string, ZoneRuntime>();
  private readonly occupants = new Map<string, Set<string>>();
  private readonly knockHistory = new Map<string, KnockRec[]>();
  private readonly activeKnocks = new Map<string, KnockRec>();
  private readonly zoneChat = new Map<string, ChatMessage[]>();
  private readonly chatSentAt = new Map<string, number[]>();
  private readonly dirtyPresence = new Set<string>();
  private readonly doorGates: readonly DoorGate<DoorAvatar>[];
  private readonly doorHooks: DoorHooks | undefined;

  constructor(opts: SpaceSimOptions) {
    this.spaceId = opts.spaceId;
    this.map = createMap(opts.map);
    this.newId = opts.newId;
    this.random = opts.random;
    this.spaceLevel = opts.spaceLevel ?? 1;
    this.spaceItems = opts.spaceItems ?? [];
    this.activeMeetups = opts.activeMeetups ?? [];
    for (const z of this.map.zones) {
      this.zones.set(z.zoneId, {
        zoneId: z.zoneId,
        mapKey: z.mapKey,
        name: z.name,
        privacy: z.privacy,
        mode: z.mode,
        locked: false,
        lockedBy: null,
      });
      this.occupants.set(z.zoneId, new Set());
    }
    this.doorGates = [
      ...builtInDoorGates<DoorAvatar>(this.map, (av, zoneId, now) => this.entryVerdict(av, zoneId, now)),
      ...(opts.doorGates ?? []),
    ];
    this.doorHooks = opts.doorHooks;
  }

  get currentTick(): number {
    return this.tickNo;
  }

  hasAvatar(userId: string): boolean {
    return this.avatars.has(userId);
  }

  get avatarCount(): number {
    return this.avatars.size;
  }

  avatarOf(userId: string): Msg<"avatar:joined">["avatar"] | undefined {
    const av = this.avatars.get(userId);
    return av ? this.toAvatarDto(av) : undefined;
  }

  zoneState(zoneId: string): ZoneRuntime | undefined {
    const z = this.zones.get(zoneId);
    return z ? { ...z } : undefined;
  }

  occupantsOf(zoneId: string): string[] {
    return [...(this.occupants.get(zoneId) ?? [])];
  }

  pendingKnockUserIds(zoneId: string): string[] {
    const ids: string[] = [];
    for (const k of this.activeKnocks.values()) if (k.zoneId === zoneId) ids.push(k.userId);
    return ids;
  }

  nearbyUserIds(userId: string, radiusTiles = PROXIMITY_ON_TILES): string[] {
    const me = this.avatars.get(userId);
    if (!me) return [];
    const r = radiusTiles * TILE_PX;
    const ids: string[] = [];
    for (const o of this.avatars.values())
      if (o !== me && Math.hypot(o.x - me.x, o.y - me.y) <= r) ids.push(o.userId);
    return ids;
  }

  join(p: JoinParams, now: number): SimResult {
    const r = emptyResult();
    const existing = this.avatars.get(p.userId);
    if (existing) {
      const resumed = true;
      if (existing.graceUntil !== null) {
        existing.graceUntil = null;
        this.setPresenceState(existing, existing.presenceBeforeGrace);
      }
      this.clearInputs(existing);
      existing.lateInputs = 0;
      existing.look = p.look;
      existing.role = p.role;
      existing.isVisitor = p.isVisitor ?? false;
      existing.zoneAccess = new Set(p.zoneAccess ?? []);
      existing.focusSession = p.focusSession ?? null;
      this.enforceZoneAccess(existing, now, r);
      r.out.push({
        to: toUser(p.userId),
        message: this.snapshot(p.userId, now, resumed) as ServerMessage,
      });
      return r;
    }

    const pos = this.pickPosition(p);
    const av: Avatar = {
      userId: p.userId,
      shortId: this.allocShortId(),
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
    this.avatars.set(av.userId, av);

    r.out.push({ to: toUser(av.userId), message: this.snapshot(av.userId, now, false) as ServerMessage });
    r.out.push({
      to: { kind: "space", except: av.userId },
      message: { type: "avatar:joined", avatar: this.toAvatarDto(av), t: now },
    });
    this.syncZone(av, now, r);
    return r;
  }

  leave(userId: string, now: number): SimResult {
    const r = emptyResult();
    const av = this.avatars.get(userId);
    if (!av) return r;
    this.removeAvatar(av, now, r);
    return r;
  }

  disconnect(userId: string, now: number): SimResult {
    const r = emptyResult();
    const av = this.avatars.get(userId);
    if (!av || av.graceUntil !== null) return r;
    av.presenceBeforeGrace = av.presence.state === "away" ? "online" : av.presence.state;
    av.graceUntil = now + GRACE_MS;
    this.clearInputs(av);
    this.setPresenceState(av, "away");
    return r;
  }

  snapshot(userId: string, now: number, resumed = false): Msg<"space:snapshot"> {
    const me = this.avatars.get(userId);
    if (!me) throw new Error(`snapshot: ${userId} is not in the space`);
    return {
      type: "space:snapshot",
      spaceId: this.spaceId,
      tick: this.tickNo,
      t: now,
      protocolVersion: PROTOCOL_VERSION,
      self: {
        userId,
        shortId: me.shortId,
        role: me.role,
        resumed,
        focusSession: me.focusSession,
      },
      spaceLevel: this.spaceLevel,
      avatars: [...this.avatars.values()].map((a) => this.toAvatarDto(a)),
      zones: [...this.zones.values()].map((z) => ({
        zoneId: z.zoneId,
        mapKey: z.mapKey,
        name: z.name,
        privacy: z.privacy,
        mode: z.mode,
        locked: z.locked,
        lockedBy: z.lockedBy,
        zoneRhythm: null,
        activeMeetupId: this.activeMeetups.find((m) => m.zoneId === z.zoneId)?.meetupId ?? null,
      })),
      areas: this.map.areas.map((a) => ({
        areaKey: a.areaKey,
        state: a.unlocked ? ("unlocked" as const) : ("locked" as const),
      })),
      spaceItems: this.spaceItems,
      activeMeetups: this.activeMeetups,
      zoneAccess: [...me.zoneAccess],
    };
  }

  handle(userId: string, msg: ClientMessage, now: number): SimResult {
    switch (msg.type) {
      case "avatar:move":
        return this.move(userId, msg, now);
      case "presence:set":
        return this.setPresence(userId, msg.state);
      case "emote:send":
        return this.emote(userId, msg.emoteKey, now);
      case "zone:lock":
        return this.lockZone(userId, msg.clientMsgId, now);
      case "zone:unlock":
        return this.unlockZone(userId, msg.clientMsgId, now);
      case "zone:knock":
        return this.knock(userId, msg, now);
      case "zone:cancel_knock":
        return this.cancelKnock(userId, msg.zoneId, now);
      case "zone:answer":
        return this.answerKnock(userId, msg, now);
      case "chat:send":
        return this.sendChat(userId, msg, now);
      case "space:leave":
        return this.leave(userId, now);
      default:
        return emptyResult();
    }
  }

  move(userId: string, input: MoveInput, now: number): SimResult {
    const r = emptyResult();
    const av = this.avatars.get(userId);
    if (!av) return this.reject(r, userId, "avatar:move", { code: "not_joined" });
    if (av.graceUntil !== null) return r;
    const okAxis = (n: number) => Number.isInteger(n) && n >= -1 && n <= 1;
    if (!Number.isInteger(input.tick) || input.tick < 0 || !okAxis(input.dx) || !okAxis(input.dy))
      return this.reject(r, userId, "avatar:move", { code: "validation_failed" });
    if (input.tick <= this.tickNo) {
      av.lateInputs += 1;
      return r;
    }
    if (input.tick > this.tickNo + MAX_INPUT_AHEAD_TICKS) return r;
    av.inputs.set(input.tick, {
      dx: input.dx,
      dy: input.dy,
      dir: input.dir,
      slackMs: this.scheduledRunTime(input.tick, now) - now,
    });
    return r;
  }

  consumeInputStats(userId: string): InputStats {
    const av = this.avatars.get(userId);
    if (!av) return { tick: this.tickNo, late: 0 };
    const stats: InputStats = { tick: this.tickNo, late: av.lateInputs };
    if (av.minSlackMs !== null) stats.slackMs = av.minSlackMs;
    av.minSlackMs = null;
    return stats;
  }

  private scheduledRunTime(tick: number, now: number): number {
    return (this.lastTickAt ?? now) + (tick - this.tickNo) * TICK_MS;
  }

  private clearInputs(av: Avatar): void {
    av.inputs.clear();
    av.intent = idleIntent();
    av.minSlackMs = null;
  }

  tick(now: number): SimResult {
    const r = emptyResult();
    this.tickNo++;
    this.lastTickAt = now;

    for (const av of [...this.avatars.values()])
      if (av.graceUntil !== null && now >= av.graceUntil) this.removeAvatar(av, now, r);

    this.expireKnocks(now, r);

    this.updateDoors(now);
    for (const av of this.avatars.values()) {
      this.applyBufferedInput(av);
      this.stepAvatar(av, now, r);
    }
    for (const av of this.avatars.values()) this.syncZone(av, now, r);
    this.cancelFarKnocks(now, r);

    for (const userId of this.dirtyPresence) {
      const av = this.avatars.get(userId);
      if (av)
        r.out.push({
          to: { kind: "space" },
          message: { type: "presence:changed", userId, presence: { ...av.presence }, t: now },
        });
    }
    this.dirtyPresence.clear();

    const delta: Msg<"avatars:delta">["avatars"] = [];
    for (const av of this.avatars.values()) {
      const state = dirIndex(av.dir) | (av.moving ? 4 : 0);
      const x = Math.max(0, Math.round(av.x));
      const y = Math.max(0, Math.round(av.y));
      const s = av.sent;
      if (x !== s.x || y !== s.y || state !== s.state) {
        delta.push([av.shortId, x, y, state]);
        av.sent = { x, y, state };
      }
    }
    if (delta.length)
      r.out.push({
        to: { kind: "space" },
        message: { type: "avatars:delta", tick: this.tickNo, t: now, avatars: delta },
      });
    return r;
  }

  private updateDoors(now: number): void {
    syncDoors(this.map, this.avatars.values(), { gates: this.doorGates, hooks: this.doorHooks, now });
  }

  private applyBufferedInput(av: Avatar): void {
    const input = av.inputs.get(this.tickNo) ?? null;
    for (const tick of av.inputs.keys()) if (tick <= this.tickNo) av.inputs.delete(tick);
    if (av.graceUntil !== null) return;
    if (input) {
      av.dir = input.dir ?? dirFromInput(input.dx, input.dy, av.dir);
      av.minSlackMs = av.minSlackMs === null ? input.slackMs : Math.min(av.minSlackMs, input.slackMs);
    }
    av.intent = advanceIntent(av.intent, input, this.tickNo);
  }

  private stepAvatar(av: Avatar, now: number, r: SimResult): void {
    av.moving = false;
    if (av.graceUntil !== null) return;
    const res = stepPosition(this.standContext(av, now), av, av.intent);
    av.x = res.x;
    av.y = res.y;
    av.moving = res.moving;
    for (const b of res.blocked) this.notifyBlocked(av, b.zoneId, b.reason, now, r);
  }

  private standContext(av: Subject, now: number): StandContext {
    return {
      map: this.map,
      currentZoneId: av.zoneId,
      entry: (zoneId) => this.entryVerdict(av, zoneId, now),
    };
  }

  private entryVerdict(av: Subject, zoneId: string, now: number): EntryVerdict {
    const d = this.entryDecision(av, zoneId, now);
    if (d.allow) return { allow: true };
    return { allow: false, reason: d.reason === "meetup_invited_only" ? "reserved" : d.reason };
  }

  private canStand(av: Subject, x: number, y: number, now: number) {
    return canStand(this.standContext(av, now), x, y);
  }

  private entryDecision(av: Subject, zoneId: string, now: number) {
    const z = this.zones.get(zoneId);
    if (!z) throw new Error(`unknown zone ${zoneId}`);
    return decideZoneEntry({
      role: av.role,
      privacy: z.privacy,
      hasZoneAccess: av.zoneAccess.has(zoneId),
      locked: z.locked,
      admitted: this.hasPass(av, zoneId, now),
      liveInvitedOnlyMeetup: false,
      isLiveMeetupInvitee: false,
    });
  }

  private hasPass(av: Subject, zoneId: string, now: number): boolean {
    const until = av.passes.get(zoneId);
    return until !== undefined && now < until;
  }

  private notifyBlocked(av: Avatar, zoneId: string, reason: BlockReason, now: number, r: SimResult): void {
    const last = av.blockedAt.get(zoneId);
    if (last !== undefined && now - last < ZONE_BLOCKED_INTERVAL_MS) return;
    av.blockedAt.set(zoneId, now);
    const key = `${zoneId}|${av.userId}`;
    const canKnockNow =
      reason === "locked" &&
      !this.activeKnocks.has(key) &&
      knockAllowed(this.knockHistory.get(key) ?? [], now).ok;
    r.out.push({
      to: toUser(av.userId),
      message: { type: "zone:blocked", zoneId, reason, canKnock: canKnockNow, t: now },
    });
  }

  private syncZone(av: Avatar, now: number, r: SimResult): void {
    const target = zoneAtFoot(this.map, av.x, av.y);
    if (target === av.zoneId) return;
    if (target) {
      const d = this.entryDecision(av, target, now);
      if (!d.allow) return;
    }
    if (av.zoneId) this.exitZone(av, now, r);
    if (target) this.enterZone(av, target, now, r);
  }

  private exitZone(av: Avatar, now: number, r: SimResult): void {
    const zoneId = av.zoneId;
    if (!zoneId) return;
    this.occupants.get(zoneId)?.delete(av.userId);
    av.zoneId = null;
    av.passes.delete(zoneId);
    r.out.push({ to: { kind: "space" }, message: { type: "zone:left", zoneId, userId: av.userId, t: now } });
    r.facts.push({ kind: "zone_left", userId: av.userId, zoneId, t: now });
    this.unlockIfEmpty(zoneId, now, r);
  }

  private enterZone(av: Avatar, zoneId: string, now: number, r: SimResult): void {
    const z = this.zones.get(zoneId);
    if (!z) return;
    const staff = av.role === "owner" || av.role === "admin";
    const via: EntryVia = !z.locked
      ? "walk"
      : staff
        ? "admin"
        : this.hasPass(av, zoneId, now)
          ? "knock"
          : "walk";
    this.occupants.get(zoneId)?.add(av.userId);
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
          activeMeetup: this.activeMeetups.find((m) => m.zoneId === zoneId) ?? null,
          pendingKnockUserIds: this.pendingKnockUserIds(zoneId),
        },
      },
    });
    r.out.push({
      to: toUser(av.userId),
      message: { type: "chat:history", channel: "zone", zoneId, chatMessages: this.zoneHistory(zoneId, now) },
    });
    r.facts.push({ kind: "zone_entered", userId: av.userId, zoneId, via, t: now });
  }

  private unlockIfEmpty(zoneId: string, now: number, r: SimResult): void {
    const z = this.zones.get(zoneId);
    if (!z?.locked) return;
    if (lockSurvives(this.occupants.get(zoneId)?.size ?? 0)) return;
    z.locked = false;
    z.lockedBy = null;
    r.out.push({
      to: { kind: "space" },
      message: { type: "zone:unlocked", zoneId, byUserId: null, reason: "emptied", t: now },
    });
    this.cancelKnocksOf(zoneId, null, now, r);
  }

  configureZone(
    zoneId: string,
    patch: { name: string; privacy: MapZoneData["privacy"]; mode: ZoneMode },
    now: number,
  ): SimResult {
    const r = emptyResult();
    const z = this.zones.get(zoneId);
    if (!z) return r;
    Object.assign(z, patch);
    r.out.push({ to: { kind: "space" }, message: { type: "zone:configured", zoneId, ...patch, t: now } });
    return r;
  }

  unlockArea(areaKey: string, questId: string | null, now: number): SimResult {
    const r = emptyResult();
    if (this.map.unlockArea(areaKey))
      r.out.push({ to: { kind: "space" }, message: { type: "area:unlocked", areaKey, questId, t: now } });
    return r;
  }

  setZoneAccess(userId: string, zoneIds: readonly string[], now: number): SimResult {
    const r = emptyResult();
    const av = this.avatars.get(userId);
    if (!av) return r;
    const next = new Set(zoneIds);
    const changed = next.size !== av.zoneAccess.size || [...next].some((id) => !av.zoneAccess.has(id));
    av.zoneAccess = next;
    if (changed)
      r.out.push({
        to: toUser(userId),
        message: { type: "zone:access_changed", zoneIds: [...next], t: now },
      });
    this.enforceZoneAccess(av, now, r);
    return r;
  }

  setRole(userId: string, role: Role, now: number): SimResult {
    const r = emptyResult();
    const av = this.avatars.get(userId);
    if (!av) return r;
    av.role = role;
    this.enforceZoneAccess(av, now, r);
    return r;
  }

  private enforceZoneAccess(av: Avatar, now: number, r: SimResult): void {
    const zoneId = av.zoneId;
    const z = zoneId ? this.zones.get(zoneId) : undefined;
    if (!zoneId || !z) return;
    const d = decideZoneEntry({
      role: av.role,
      privacy: z.privacy,
      hasZoneAccess: av.zoneAccess.has(zoneId),
      locked: false,
      admitted: this.hasPass(av, zoneId, now),
      liveInvitedOnlyMeetup: false,
      isLiveMeetupInvitee: false,
    });
    if (d.allow) return;
    this.exitZone(av, now, r);
    const pos = this.pickPosition({ role: av.role, zoneAccess: [...av.zoneAccess], savedPosition: null });
    av.x = pos.x;
    av.y = pos.y;
    this.clearInputs(av);
  }

  lockZone(userId: string, clientMsgId: string, now: number): SimResult {
    const r = emptyResult();
    const av = this.avatars.get(userId);
    const ref = "zone:lock";
    if (!av) return this.reject(r, userId, ref, { code: "not_joined" }, clientMsgId);
    const z = av.zoneId ? this.zones.get(av.zoneId) : undefined;
    if (!z) return this.reject(r, userId, ref, { code: "not_in_zone" }, clientMsgId);
    if (!can(av.role, "zone.lock", { isVisitor: av.isVisitor, inZone: true, zonePrivacy: z.privacy }))
      return this.reject(r, userId, ref, { code: "forbidden" }, clientMsgId);
    if (z.locked)
      return this.reject(r, userId, ref, { code: "conflict", detail: "already_locked" }, clientMsgId);
    z.locked = true;
    z.lockedBy = userId;
    r.out.push({
      to: { kind: "space" },
      message: { type: "zone:locked", zoneId: z.zoneId, byUserId: userId, t: now },
    });
    return this.ack(r, userId, clientMsgId, now);
  }

  unlockZone(userId: string, clientMsgId: string, now: number): SimResult {
    const r = emptyResult();
    const av = this.avatars.get(userId);
    const ref = "zone:unlock";
    if (!av) return this.reject(r, userId, ref, { code: "not_joined" }, clientMsgId);
    const z = av.zoneId ? this.zones.get(av.zoneId) : undefined;
    if (!z) return this.reject(r, userId, ref, { code: "not_in_zone" }, clientMsgId);
    if (!can(av.role, "zone.unlock", { isVisitor: av.isVisitor, inZone: true, zonePrivacy: z.privacy }))
      return this.reject(r, userId, ref, { code: "forbidden" }, clientMsgId);
    if (!z.locked)
      return this.reject(r, userId, ref, { code: "conflict", detail: "not_locked" }, clientMsgId);
    z.locked = false;
    z.lockedBy = null;
    r.out.push({
      to: { kind: "space" },
      message: { type: "zone:unlocked", zoneId: z.zoneId, byUserId: userId, reason: "manual", t: now },
    });
    this.cancelKnocksOf(z.zoneId, userId, now, r);
    return this.ack(r, userId, clientMsgId, now);
  }

  knock(userId: string, m: { clientMsgId: string; zoneId: string }, now: number): SimResult {
    const r = emptyResult();
    const ref = "zone:knock";
    const av = this.avatars.get(userId);
    if (!av) return this.reject(r, userId, ref, { code: "not_joined" }, m.clientMsgId);
    const z = this.zones.get(m.zoneId);
    if (!z) return this.reject(r, userId, ref, { code: "not_found" }, m.clientMsgId);
    if (!can(av.role, "zone.knock", { isVisitor: av.isVisitor, inZone: av.zoneId === z.zoneId }))
      return this.reject(r, userId, ref, { code: "forbidden", detail: "already_inside" }, m.clientMsgId);
    if (z.privacy === "private") return this.reject(r, userId, ref, { code: "zone_private" }, m.clientMsgId);
    if (!z.locked)
      return this.reject(r, userId, ref, { code: "conflict", detail: "not_locked" }, m.clientMsgId);
    if (this.map.distanceToZonePx(z.zoneId, av.x, av.y) > KNOCK_MAX_DISTANCE_PX)
      return this.reject(r, userId, ref, { code: "forbidden", detail: "too_far" }, m.clientMsgId);

    const key = `${z.zoneId}|${userId}`;
    const pending = this.activeKnocks.get(key);
    if (pending && knockStatus(pending, now) === "pending")
      return this.reject(r, userId, ref, { code: "knock_pending" }, m.clientMsgId);
    const history = (this.knockHistory.get(key) ?? []).filter((k) => now - k.createdAt < KNOCK_WINDOW_MS);
    const verdict = knockAllowed(history, now);
    if (!verdict.ok)
      return this.reject(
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
    this.knockHistory.set(key, history);
    this.activeKnocks.set(key, rec);
    r.out.push({
      to: this.zoneAudience(z.zoneId, userId),
      message: {
        type: "zone:knocked",
        zoneId: z.zoneId,
        userId,
        displayName: av.displayName,
        expiresAt: knockExpiresAt(now),
        t: now,
      },
    });
    return this.ack(r, userId, m.clientMsgId, now);
  }

  cancelKnock(userId: string, zoneId: string, now: number): SimResult {
    const r = emptyResult();
    const rec = this.activeKnocks.get(`${zoneId}|${userId}`);
    if (rec) this.resolveKnock(rec, "cancelled", null, now, r);
    return r;
  }

  answerKnock(
    userId: string,
    m: { clientMsgId: string; userId: string; accept: boolean },
    now: number,
  ): SimResult {
    const r = emptyResult();
    const ref = "zone:answer";
    const av = this.avatars.get(userId);
    if (!av) return this.reject(r, userId, ref, { code: "not_joined" }, m.clientMsgId);
    if (!av.zoneId) return this.reject(r, userId, ref, { code: "not_in_zone" }, m.clientMsgId);
    if (!can(av.role, "zone.answer_knock", { isVisitor: av.isVisitor, inZone: true }))
      return this.reject(r, userId, ref, { code: "forbidden" }, m.clientMsgId);
    const rec = this.activeKnocks.get(`${av.zoneId}|${m.userId}`);
    if (!rec)
      return this.reject(r, userId, ref, { code: "conflict", detail: "no_pending_knock" }, m.clientMsgId);
    if (knockStatus(rec, now) !== "pending") {
      this.resolveKnock(rec, "expired", null, knockExpiresAt(rec.createdAt), r);
      return this.reject(r, userId, ref, { code: "conflict", detail: "expired" }, m.clientMsgId);
    }
    this.resolveKnock(rec, m.accept ? "accepted" : "declined", userId, now, r);
    return this.ack(r, userId, m.clientMsgId, now);
  }

  private resolveKnock(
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
      this.avatars.get(rec.userId)?.passes.set(rec.zoneId, rec.passUntil);
    }
    this.activeKnocks.delete(`${rec.zoneId}|${rec.userId}`);
    r.out.push({
      to: this.zoneAudience(rec.zoneId, rec.userId),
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

  private cancelKnocksOf(zoneId: string, byUserId: string | null, now: number, r: SimResult): void {
    for (const rec of [...this.activeKnocks.values()])
      if (rec.zoneId === zoneId) this.resolveKnock(rec, "cancelled", byUserId, now, r);
  }

  private expireKnocks(now: number, r: SimResult): void {
    for (const rec of [...this.activeKnocks.values()])
      if (knockStatus(rec, now) === "expired")
        this.resolveKnock(rec, "expired", null, knockExpiresAt(rec.createdAt), r);
    for (const av of this.avatars.values())
      for (const [zoneId, until] of av.passes)
        if (av.zoneId !== zoneId && now >= until) av.passes.delete(zoneId);
  }

  private cancelFarKnocks(now: number, r: SimResult): void {
    for (const rec of [...this.activeKnocks.values()]) {
      const av = this.avatars.get(rec.userId);
      if (!av || this.map.distanceToZonePx(rec.zoneId, av.x, av.y) > KNOCK_CANCEL_DISTANCE_PX)
        this.resolveKnock(rec, "cancelled", null, now, r);
    }
  }

  private zoneAudience(zoneId: string, extraUserId: string): Target {
    const ids = new Set(this.occupants.get(zoneId) ?? []);
    ids.add(extraUserId);
    return { kind: "users", userIds: [...ids] };
  }

  setPresence(userId: string, state: Exclude<PresenceStateValue, "offline">): SimResult {
    const av = this.avatars.get(userId);
    if (av && av.graceUntil === null) this.setPresenceState(av, state);
    return emptyResult();
  }

  setActivity(userId: string, activity: Activity): SimResult {
    const av = this.avatars.get(userId);
    if (av && av.presence.activity !== activity) {
      av.presence = { ...av.presence, activity };
      this.dirtyPresence.add(userId);
    }
    return emptyResult();
  }

  private setPresenceState(av: Avatar, state: PresenceStateValue): void {
    if (av.presence.state === state) return;
    av.presence = { ...av.presence, state };
    this.dirtyPresence.add(av.userId);
  }

  emote(userId: string, emoteKey: string, now: number): SimResult {
    const r = emptyResult();
    if (this.avatars.has(userId))
      r.out.push({ to: { kind: "space" }, message: { type: "emote:shown", userId, emoteKey, t: now } });
    return r;
  }

  seedZoneHistory(zoneId: string, messages: readonly ChatMessage[]): void {
    this.zoneChat.set(zoneId, [...messages]);
  }

  sendChat(
    userId: string,
    m: {
      clientMsgId: string;
      channel: ChatMessage["channel"];
      text: string;
      toUserId?: string;
      fileId?: string;
    },
    now: number,
  ): SimResult {
    const r = emptyResult();
    const ref = "chat:send";
    const av = this.avatars.get(userId);
    if (!av) return this.reject(r, userId, ref, { code: "not_joined" }, m.clientMsgId);
    const text = m.text.trim();
    if (text.length === 0 || text.length > CHAT.maxLength)
      return this.reject(r, userId, ref, { code: "validation_failed", detail: "text" }, m.clientMsgId);
    if ((m.channel === "dm") !== (m.toUserId !== undefined) || m.toUserId === userId)
      return this.reject(r, userId, ref, { code: "validation_failed", detail: "toUserId" }, m.clientMsgId);

    let zoneId: string | null = null;
    let audience: Target;
    if (m.channel === "space") {
      if (!can(av.role, "chat.send_space", { isVisitor: av.isVisitor }))
        return this.reject(r, userId, ref, { code: "forbidden" }, m.clientMsgId);
      audience = { kind: "space" };
    } else if (m.channel === "zone") {
      zoneId = av.zoneId;
      if (!zoneId || !can(av.role, "chat.send_zone", { isVisitor: av.isVisitor, inZone: true }))
        return this.reject(r, userId, ref, { code: "not_in_zone" }, m.clientMsgId);
      audience = { kind: "users", userIds: this.occupantsOf(zoneId) };
    } else {
      audience = { kind: "users", userIds: [userId, m.toUserId as string] };
    }

    const sent = (this.chatSentAt.get(userId) ?? []).filter((t) => now - t < CHAT.sustained.windowMs);
    if (!chatAllowed(sent, now)) {
      this.chatSentAt.set(userId, sent);
      return this.reject(
        r,
        userId,
        ref,
        { code: "rate_limited", retryAfterMs: this.chatRetryAfter(sent, now) },
        m.clientMsgId,
      );
    }
    sent.push(now);
    this.chatSentAt.set(userId, sent);

    const chatMessage: ChatMessage = {
      chatMessageId: this.newId(),
      channel: m.channel,
      spaceId: m.channel === "dm" ? null : this.spaceId,
      zoneId,
      senderId: userId,
      toUserId: m.toUserId ?? null,
      text,
      fileId: m.fileId ?? null,
      t: now,
    };
    if (zoneId) {
      const list = this.zoneChat.get(zoneId) ?? [];
      list.push(chatMessage);
      if (list.length > CHAT.zoneHistory.count) list.splice(0, list.length - CHAT.zoneHistory.count);
      this.zoneChat.set(zoneId, list);
    }
    r.out.push({ to: audience, message: { type: "chat:message", chatMessage } });
    r.facts.push({ kind: "chat_sent", chatMessage });
    return this.ack(r, userId, m.clientMsgId, now, chatMessage.chatMessageId);
  }

  private zoneHistory(zoneId: string, now: number): ChatMessage[] {
    return (this.zoneChat.get(zoneId) ?? [])
      .filter((c) => now - c.t < CHAT.zoneHistory.windowMs)
      .slice(-CHAT.zoneHistory.count);
  }

  private chatRetryAfter(sent: readonly number[], now: number): number {
    const waits: number[] = [];
    const inBurst = sent.filter((t) => now - t < CHAT.burst.windowMs).sort((a, b) => a - b);
    if (inBurst.length >= CHAT.burst.count)
      waits.push((inBurst[inBurst.length - CHAT.burst.count] ?? now) + CHAT.burst.windowMs - now);
    const inMin = [...sent].sort((a, b) => a - b);
    if (inMin.length >= CHAT.sustained.count)
      waits.push((inMin[inMin.length - CHAT.sustained.count] ?? now) + CHAT.sustained.windowMs - now);
    return Math.max(1, ...waits);
  }

  private removeAvatar(av: Avatar, now: number, r: SimResult): void {
    for (const rec of [...this.activeKnocks.values()])
      if (rec.userId === av.userId) this.resolveKnock(rec, "cancelled", null, now, r);
    this.exitZone(av, now, r);
    this.avatars.delete(av.userId);
    this.dirtyPresence.delete(av.userId);
    this.freedShortIds.push(av.shortId);
    const sent = (this.chatSentAt.get(av.userId) ?? []).filter((t) => now - t < CHAT.sustained.windowMs);
    if (sent.length) this.chatSentAt.set(av.userId, sent);
    else this.chatSentAt.delete(av.userId);
    r.out.push({
      to: { kind: "space", except: av.userId },
      message: { type: "avatar:left", userId: av.userId, shortId: av.shortId, t: now },
    });
  }

  private allocShortId(): number {
    let id: number;
    if (this.nextShortId <= 65_535) id = this.nextShortId++;
    else {
      const reused = this.freedShortIds.shift();
      if (reused === undefined) throw new Error("space is full: no shortId left");
      id = reused;
    }
    return id;
  }

  private toAvatarDto(a: Avatar): Msg<"avatar:joined">["avatar"] {
    return {
      userId: a.userId,
      shortId: a.shortId,
      handle: a.handle,
      displayName: a.displayName,
      look: a.look,
      x: Math.max(0, Math.round(a.x)),
      y: Math.max(0, Math.round(a.y)),
      dir: a.dir,
      moving: a.moving,
      presence: { ...a.presence },
      zoneId: a.zoneId,
    };
  }

  private standable(p: SpawnParams, x: number, y: number): boolean {
    const subject: Subject = {
      role: p.role,
      zoneId: null,
      zoneAccess: new Set(p.zoneAccess ?? []),
      passes: new Map(),
    };
    return this.canStand(subject, x, y, 0) === true;
  }

  private pickPosition(p: SpawnParams): { x: number; y: number } {
    const saved = p.savedPosition;
    if (saved && this.standable(p, saved.x, saved.y)) return { x: saved.x, y: saved.y };

    const spawns = this.map.spawns.length ? this.map.spawns : [{ tx: 1, ty: 1 }];
    let best = spawns[0] as { tx: number; ty: number };
    let bestCrowd = Number.POSITIVE_INFINITY;
    for (const s of spawns) {
      const cx = s.tx * TILE_PX + TILE_PX / 2;
      const cy = s.ty * TILE_PX + TILE_PX / 2;
      let crowd = 0;
      for (const o of this.avatars.values()) if (Math.hypot(o.x - cx, o.y - cy) < TILE_PX) crowd++;
      if (crowd < bestCrowd) {
        best = s;
        bestCrowd = crowd;
      }
    }
    const cx = best.tx * TILE_PX + TILE_PX / 2;
    const cy = best.ty * TILE_PX + TILE_PX / 2;
    const R = SPAWN_JITTER_TILES * TILE_PX;
    for (let i = 0; i < 12; i++) {
      const ang = this.random() * Math.PI * 2;
      const rad = Math.sqrt(this.random()) * R;
      const x = Math.round(cx + Math.cos(ang) * rad);
      const y = Math.round(cy + Math.sin(ang) * rad);
      if (this.standable(p, x, y) && this.map.zoneIdAt(footTx(x), footTy(y)) === null) return { x, y };
    }
    return { x: cx, y: cy };
  }

  private ack(r: SimResult, userId: string, clientMsgId: string, now: number, refId?: string): SimResult {
    r.out.push({
      to: toUser(userId),
      message:
        refId === undefined
          ? { type: "message:acked", clientMsgId, t: now }
          : { type: "message:acked", clientMsgId, refId, t: now },
    });
    return r;
  }

  private reject(r: SimResult, userId: string, refType: string, e: Reject, clientMsgId?: string): SimResult {
    const message: Msg<"message:rejected"> = { type: "message:rejected", refType, code: e.code };
    if (clientMsgId !== undefined) message.clientMsgId = clientMsgId;
    if (e.detail !== undefined) message.detail = e.detail;
    if (e.retryAfterMs !== undefined) message.retryAfterMs = e.retryAfterMs;
    r.out.push({ to: toUser(userId), message });
    return r;
  }
}

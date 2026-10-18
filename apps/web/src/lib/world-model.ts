/**
 * Client-side mirror of one space, fed by server messages. Pure data + methods (no DOM, no socket) so it can be
 * unit tested. The server decides everything; this only stores what it said and smooths positions for drawing.
 */
import { type Avatar, DIRS, type ServerMessage } from "@xom/protocol";

type RtChatMessage = Extract<ServerMessage, { type: "chat:message" }>["chatMessage"];

/** Server sends positions at 15 Hz. */
export const DELTA_INTERVAL_MS = 1000 / 15;
/** A jump larger than this (pixels) is a teleport: snap instead of gliding through walls. */
export const SNAP_DISTANCE_PX = 96;
const MAX_CHAT = 200;

export type Dir = (typeof DIRS)[number];

export interface AvatarView {
  userId: string;
  shortId: number;
  handle: string;
  displayName: string;
  presence: string;
  zoneId: string | null;
  dir: Dir;
  moving: boolean;
  /** Interpolation segment: glide from (fromX, fromY) to (toX, toY) over DELTA_INTERVAL_MS starting at t0. */
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  t0: number;
}

export interface ZoneView {
  zoneId: string;
  mapKey: string;
  name: string;
  privacy: string;
  mode: string;
  locked: boolean;
  lockedBy: string | null;
}

export interface KnockView {
  zoneId: string;
  userId: string;
  displayName: string;
  expiresAt: number;
}

export interface BlockedView {
  zoneId: string;
  canKnock: boolean;
  at: number;
}

export type MyKnock = {
  zoneId: string;
  status: "pending" | "accepted" | "declined" | "expired" | "cancelled";
};

export interface RejectedView {
  refType: string;
  code: string;
  detail?: string | undefined;
}

/** What changed, so the UI knows whether to re-render lists (deltas alone do not need it). */
export type Change = "none" | "positions" | "state";

export function dirFromState(state: number): Dir {
  return DIRS[state & 3] ?? "down";
}

/** Current drawn position of an avatar: linear glide between the last two server positions. */
export function positionAt(a: AvatarView, now: number): { x: number; y: number } {
  const k = Math.min(1, Math.max(0, (now - a.t0) / DELTA_INTERVAL_MS));
  return { x: a.fromX + (a.toX - a.fromX) * k, y: a.fromY + (a.toY - a.fromY) * k };
}

/** Point an avatar's glide at a new server position, starting from wherever it is drawn now. */
export function retarget(a: AvatarView, x: number, y: number, now: number): void {
  const cur = positionAt(a, now);
  const far = Math.hypot(x - cur.x, y - cur.y) > SNAP_DISTANCE_PX;
  a.fromX = far ? x : cur.x;
  a.fromY = far ? y : cur.y;
  a.toX = x;
  a.toY = y;
  a.t0 = now;
}

function viewOf(av: Avatar, now: number): AvatarView {
  return {
    userId: av.userId,
    shortId: av.shortId,
    handle: av.handle,
    displayName: av.displayName,
    presence: av.presence.state,
    zoneId: av.zoneId,
    dir: av.dir,
    moving: av.moving,
    fromX: av.x,
    fromY: av.y,
    toX: av.x,
    toY: av.y,
    t0: now,
  };
}

export class WorldModel {
  selfUserId = "";
  selfShortId = -1;
  role = "";
  ready = false;
  readonly avatars = new Map<number, AvatarView>();
  readonly zones = new Map<string, ZoneView>();
  chat: RtChatMessage[] = [];
  knocks: KnockView[] = [];
  blocked: BlockedView | null = null;
  myKnock: MyKnock | null = null;
  lastRejected: RejectedView | null = null;
  lastSeq = 0;

  get self(): AvatarView | undefined {
    return this.avatars.get(this.selfShortId);
  }

  get selfZoneId(): string | null {
    return this.self?.zoneId ?? null;
  }

  byUser(userId: string): AvatarView | undefined {
    for (const a of this.avatars.values()) if (a.userId === userId) return a;
    return undefined;
  }

  /** Apply one decoded server message. `now` is local time in ms (only used to time glides). */
  apply(msg: ServerMessage, now: number): Change {
    switch (msg.type) {
      case "space:snapshot": {
        this.selfUserId = msg.self.userId;
        this.selfShortId = msg.self.shortId;
        this.role = msg.self.role;
        this.lastSeq = msg.self.lastSeq;
        this.avatars.clear();
        for (const av of msg.avatars) this.avatars.set(av.shortId, viewOf(av, now));
        this.zones.clear();
        for (const z of msg.zones) this.zones.set(z.zoneId, { ...z });
        this.knocks = [];
        this.blocked = null;
        this.myKnock = null;
        this.ready = true;
        return "state";
      }
      case "avatars:delta": {
        for (const [shortId, x, y, state] of msg.avatars) {
          const a = this.avatars.get(shortId);
          if (!a) continue;
          retarget(a, x, y, now);
          a.dir = dirFromState(state);
          a.moving = (state & 4) !== 0;
        }
        return "positions";
      }
      case "avatar:joined": {
        this.avatars.set(msg.avatar.shortId, viewOf(msg.avatar, now));
        return "state";
      }
      case "avatar:left": {
        this.avatars.delete(msg.shortId);
        return "state";
      }
      case "presence:changed": {
        const a = this.byUser(msg.userId);
        if (a) a.presence = msg.presence.state;
        return "state";
      }
      case "zone:entered": {
        const a = this.byUser(msg.userId);
        if (a) a.zoneId = msg.zoneId;
        if (msg.userId === this.selfUserId) {
          this.blocked = null;
          if (this.myKnock?.zoneId === msg.zoneId) this.myKnock = null;
          const pending = msg.context?.pendingKnockUserIds ?? [];
          for (const userId of pending) {
            if (!this.knocks.some((k) => k.zoneId === msg.zoneId && k.userId === userId))
              this.knocks.push({
                zoneId: msg.zoneId,
                userId,
                displayName: this.byUser(userId)?.displayName ?? "Một người",
                expiresAt: msg.t + 60_000,
              });
          }
        }
        return "state";
      }
      case "zone:left": {
        const a = this.byUser(msg.userId);
        if (a && a.zoneId === msg.zoneId) a.zoneId = null;
        if (msg.userId === this.selfUserId) this.knocks = [];
        return "state";
      }
      case "zone:locked": {
        const z = this.zones.get(msg.zoneId);
        if (z) {
          z.locked = true;
          z.lockedBy = msg.byUserId;
        }
        return "state";
      }
      case "zone:unlocked": {
        const z = this.zones.get(msg.zoneId);
        if (z) {
          z.locked = false;
          z.lockedBy = null;
        }
        return "state";
      }
      case "zone:configured": {
        const z = this.zones.get(msg.zoneId);
        if (z) {
          z.name = msg.name;
          z.privacy = msg.privacy;
          z.mode = msg.mode;
        }
        return "state";
      }
      case "zone:blocked": {
        this.blocked = { zoneId: msg.zoneId, canKnock: msg.canKnock, at: now };
        return "state";
      }
      case "zone:knocked": {
        if (msg.userId === this.selfUserId) {
          this.myKnock = { zoneId: msg.zoneId, status: "pending" };
        } else if (!this.knocks.some((k) => k.zoneId === msg.zoneId && k.userId === msg.userId)) {
          this.knocks.push({
            zoneId: msg.zoneId,
            userId: msg.userId,
            displayName: msg.displayName,
            expiresAt: msg.expiresAt,
          });
        }
        return "state";
      }
      case "zone:knock_answered": {
        this.knocks = this.knocks.filter((k) => !(k.zoneId === msg.zoneId && k.userId === msg.userId));
        if (msg.userId === this.selfUserId && this.myKnock?.zoneId === msg.zoneId)
          this.myKnock = { zoneId: msg.zoneId, status: msg.outcome };
        return "state";
      }
      case "chat:message": {
        this.pushChat(msg.chatMessage);
        return "state";
      }
      case "chat:history": {
        for (const m of msg.chatMessages) this.pushChat(m);
        return "state";
      }
      case "chat:removed": {
        this.chat = this.chat.filter((m) => m.chatMessageId !== msg.chatMessageId);
        return "state";
      }
      case "message:rejected": {
        this.lastRejected = { refType: msg.refType, code: msg.code, detail: msg.detail };
        return "state";
      }
      default:
        return "none";
    }
  }

  private pushChat(m: RtChatMessage): void {
    if (this.chat.some((c) => c.chatMessageId === m.chatMessageId)) return;
    this.chat.push(m);
    if (this.chat.length > MAX_CHAT) this.chat = this.chat.slice(-MAX_CHAT);
  }
}

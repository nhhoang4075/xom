import type { MeetupBrief, ServerMessage } from "@xom/protocol/realtime";
import type { FocusEndReason, FocusRhythmSegment, Rhythm } from "#src/rules/focus.ts";
import type { Knock, Role } from "#src/rules/zone.ts";
import type { DoorGate, DoorHooks } from "#src/sim/door/door-gates.ts";
import type { FocusTracker } from "#src/sim/focus/sim-focus.ts";
import { type MapData, type MapZoneData, type SimMap, TILE_PX, type ZoneMode } from "#src/sim/map.ts";
import type { IntentState, MoveCommand } from "#src/sim/movement.ts";
import type { RecordingFact, RecordingRuntime } from "#src/sim/recorder/recorder-types.ts";
import type { ZoneRhythmRuntime } from "#src/sim/zone/zone-rhythm.ts";

export const GRACE_MS = 30_000;
export const KNOCK_MAX_DISTANCE_PX = 2 * TILE_PX;
export const KNOCK_CANCEL_DISTANCE_PX = 4 * TILE_PX;
export const ZONE_BLOCKED_INTERVAL_MS = 2_000;
export const SPAWN_JITTER_TILES = 2;
export const PROXIMITY_ON_TILES = 3;
export const PROXIMITY_OFF_TILES = 3.6;

export type Msg<T extends ServerMessage["type"]> = Extract<ServerMessage, { type: T }>;
export type ErrorCode = Msg<"message:rejected">["code"];
export type Presence = Msg<"presence:changed">["presence"];
export type PresenceStateValue = Presence["state"];
export type Activity = Presence["activity"];
export type ChatMessage = Msg<"chat:message">["chatMessage"];
export type Look = Msg<"avatar:joined">["avatar"]["look"];
export type Dir = Msg<"avatar:joined">["avatar"]["dir"];
export type EntryVia = Msg<"zone:entered">["via"];

export type Target = { kind: "space"; except?: string } | { kind: "users"; userIds: readonly string[] };

export interface Outgoing {
  to: Target;
  message: ServerMessage;
}

export type SimFact =
  | RecordingFact
  | { kind: "zone_entered"; userId: string; zoneId: string; via: EntryVia; t: number }
  | { kind: "zone_left"; userId: string; zoneId: string; t: number }
  | { kind: "chat_sent"; chatMessage: ChatMessage }
  | {
      kind: "focus_started";
      focusSessionId: string;
      userId: string;
      rhythm: Rhythm;
      rhythmAnchorAt: number;
      zoneId: string | null;
      startedAt: number;
    }
  | {
      kind: "focus_check_requested";
      focusSessionId: string;
      userId: string;
      checkId: string;
      deadline: number;
      at: number;
    }
  | { kind: "focus_confirmed"; focusSessionId: string; userId: string; lastConfirmedAt: number }
  | {
      kind: "focus_rhythm_changed";
      focusSessionId: string;
      userId: string;
      rhythm: Rhythm;
      rhythmSegments: readonly FocusRhythmSegment[];
      zoneId: string | null;
      at: number;
    }
  | {
      kind: "focus_ended";
      focusSessionId: string;
      userId: string;
      rhythm: Rhythm;
      startedAt: number;
      endedAt: number;
      focusedSeconds: number;
      focusedMinutes: number;
      reason: FocusEndReason;
    };

export interface SimResult {
  out: Outgoing[];
  facts: SimFact[];
}

export interface ZoneReservation {
  meetup: MeetupBrief;
  inviteOnly: boolean;
  allowedUserIds: ReadonlySet<string>;
}

export interface SpaceSimOptions {
  spaceId: string;
  map: MapData;
  newId: () => string;
  random: () => number;
  spaceLevel?: 1 | 2 | 3 | 4;
  spaceItems?: Msg<"space:snapshot">["spaceItems"];
  doorGates?: readonly DoorGate<DoorAvatar>[];
  doorHooks?: DoorHooks;
}

export interface JoinParams {
  userId: string;
  handle: string;
  displayName: string;
  look: Look;
  role: Role;
  showFocusing?: boolean;
  isVisitor?: boolean;
  npc?: boolean;
  zoneAccess?: readonly string[];
  savedPosition?: { x: number; y: number; elevation?: number } | null;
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

export interface BufferedInput extends MoveCommand {
  dir?: Dir;
  slackMs: number;
}

export interface InputStats {
  tick: number;
  late: number;
  slackMs?: number;
}

export interface Avatar {
  userId: string;
  shortId: number;
  handle: string;
  displayName: string;
  look: Look;
  role: Role;
  showFocusing: boolean;
  isVisitor: boolean;
  npc?: boolean;
  x: number;
  y: number;
  elevation: number;
  dir: Dir;
  moving: boolean;
  presence: Presence;
  publishing: boolean;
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
  sent: { x: number; y: number; elevation: number; state: number };
}

export interface KnockRec extends Knock {
  zoneId: string;
  userId: string;
  displayName: string;
  passUntil: number | null;
}

export type Reject = { code: ErrorCode; detail?: string; retryAfterMs?: number };

export type SpawnParams = Pick<JoinParams, "userId" | "role" | "zoneAccess" | "savedPosition">;

export type Subject = Pick<Avatar, "userId" | "role" | "zoneId" | "zoneAccess" | "passes">;

export type DoorAvatar = Pick<
  Avatar,
  "userId" | "x" | "y" | "elevation" | "zoneId" | "role" | "zoneAccess" | "passes"
>;

export interface SimState {
  readonly spaceId: string;
  readonly map: SimMap;
  readonly newId: () => string;
  readonly random: () => number;
  spaceLevel: 1 | 2 | 3 | 4;
  readonly spaceItems: Msg<"space:snapshot">["spaceItems"];
  readonly activeMeetups: ZoneReservation[];
  reservations: readonly ZoneReservation[];
  tickNo: number;
  lastTickAt: number | null;
  readonly avatars: Map<string, Avatar>;
  readonly freedShortIds: number[];
  nextShortId: number;
  readonly zones: Map<string, ZoneRuntime>;
  readonly occupants: Map<string, Set<string>>;
  readonly knockHistory: Map<string, KnockRec[]>;
  readonly activeKnocks: Map<string, KnockRec>;
  readonly zoneChat: Map<string, ChatMessage[]>;
  readonly chatSentAt: Map<string, number[]>;
  readonly unstuckAt: Map<string, number>;
  readonly dirtyPresence: Set<string>;
  readonly focusTrackers: Map<string, FocusTracker>;
  readonly zoneRhythms: Map<string, ZoneRhythmRuntime>;
  readonly recordings: Map<string, RecordingRuntime>;
  readonly doorGates: readonly DoorGate<DoorAvatar>[];
  readonly doorHooks: DoorHooks | undefined;
}

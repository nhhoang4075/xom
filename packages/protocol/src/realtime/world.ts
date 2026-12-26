import { z } from "zod";
import { AREA_STATES, ZOOM_LEVELS } from "#src/enums.ts";
import { NpcKey, NpcReply, NpcRequest } from "#src/npc.ts";
import {
  Dir,
  DisplayName,
  Elevation,
  EmoteKey,
  EpochMs,
  Handle,
  Id,
  Look,
  MapKey,
  Presence,
  PresenceState,
  Px,
  Rhythm,
  Role,
  SpaceItem,
  Tile,
  ZoneMode,
  ZonePrivacy,
  ZoneRhythm,
} from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { ClientMsgId, defineMessage, perSecond } from "./define.ts";
import { RecorderState } from "./recorder.ts";

export const ShortId = z.int().min(0).max(65_535);

export const Avatar = named(
  "Avatar",
  z.object({
    userId: Id,
    shortId: ShortId,
    handle: Handle,
    displayName: DisplayName,
    look: Look,
    x: Px,
    y: Px,
    elevation: Elevation,
    dir: Dir,
    moving: z.boolean(),
    presence: Presence,
    zoneId: Id.nullable(),
    publishing: z.boolean().optional(),
    human: z.boolean().optional(),
  }),
  "The avatar of a user in a space, as in space:snapshot and avatar:joined. `publishing` is true while the user has a microphone, camera or screen share on (media:set_publishing); missing means false. `human` is true for a real person; missing or false means not a real person (an NPC), who never counts for the recorder's REC light or consent.",
);
export type Avatar = z.infer<typeof Avatar>;

export const ZoneState = named(
  "ZoneState",
  z.object({
    zoneId: Id,
    mapKey: MapKey,
    name: z.string().min(1).max(40),
    privacy: ZonePrivacy,
    mode: ZoneMode,
    locked: z.boolean(),
    lockedBy: Id.nullable(),
    zoneRhythm: ZoneRhythm.nullable(),
    activeMeetupId: Id.nullable(),
  }),
  "Current state of a zone in a space.",
);

export const MeetupBrief = named(
  "MeetupBrief",
  z.object({
    meetupId: Id,
    title: z.string().min(1).max(120),
    zoneId: Id.nullable(),
    hostId: Id,
    startsAt: EpochMs,
    endsAt: EpochMs,
  }),
);
export type MeetupBrief = z.infer<typeof MeetupBrief>;

export const ActiveMeetup = named(
  "ActiveMeetup",
  MeetupBrief.extend({
    title: MeetupBrief.shape.title.nullable(),
    hostId: Id.nullable(),
  }),
  'A live meetup as the recipient may see it. `title` and `hostId` are both null when the recipient may not view the meetup (`meetup.view`); the client then shows "Sự kiện riêng" and the time.',
);
export type ActiveMeetup = z.infer<typeof ActiveMeetup>;

export const FocusSessionBrief = named(
  "FocusSessionBrief",
  z.object({
    focusSessionId: Id,
    rhythm: Rhythm,
    startedAt: EpochMs,
    zoneRhythmZoneId: Id.nullable(),
    nextCheckAt: EpochMs,
  }),
);
export type FocusSessionBrief = z.infer<typeof FocusSessionBrief>;

export const SpaceJoin = defineMessage(
  "space:join",
  {
    spaceId: Id,
    protocolVersion: z.int().positive(),
    clientVersion: z.string().max(40).optional(),
  },
  {
    direction: "c2s",
    summary: "First message after opening the connection. The server replies with space:snapshot.",
    rate: { max: 2, perMs: 10_000 },
  },
);

export const SpaceLeave = defineMessage(
  "space:leave",
  {},
  {
    direction: "c2s",
    summary:
      "Leave the space on purpose (no seat is held during the grace period). The server closes the connection with reason normal.",
    rate: perSecond(1),
  },
);

export const SpaceSnapshot = defineMessage(
  "space:snapshot",
  {
    spaceId: Id,
    tick: z.int().nonnegative(),
    t: EpochMs,
    protocolVersion: z.int().positive(),
    self: z.object({
      userId: Id,
      shortId: ShortId,
      role: Role,
      resumed: z.boolean(),
      focusSession: FocusSessionBrief.nullable(),
    }),
    spaceLevel: z.int().min(1).max(4),
    avatars: z.array(Avatar),
    zones: z.array(ZoneState),
    areas: z.array(z.object({ areaKey: MapKey, state: z.enum(AREA_STATES) })),
    spaceItems: z.array(SpaceItem),
    activeMeetups: z.array(ActiveMeetup),
    zoneAccess: z.array(Id).optional(),
    recorders: z.array(RecorderState).optional(),
  },
  {
    direction: "s2c",
    summary:
      "The whole space state, sent on join, on reconnect and on a long-distance teleport. zoneAccess is the list of private zones the recipient may enter (zone_access).",
    audience: "the person who just joined",
  },
);

export const AvatarMove = defineMessage(
  "avatar:move",
  {
    tick: z.int().nonnegative(),
    dx: z.int().min(-1).max(1),
    dy: z.int().min(-1).max(1),
    dir: Dir.optional(),
  },
  {
    direction: "c2s",
    summary: "Movement intent (direction + tick). At most 20 times per second.",
    rate: perSecond(20),
  },
);

export const AvatarUnstuck = defineMessage(
  "avatar:unstuck",
  { clientMsgId: ClientMsgId },
  {
    direction: "c2s",
    summary: "Ask the server to move the avatar to a free lobby spawn position.",
    rate: { max: 1, perMs: 10_000 },
    ack: true,
  },
);

export const DeltaAvatar = z.tuple([ShortId, Px, Px, Elevation, z.int().min(0).max(15)]);
export const DeltaFarAvatar = z.tuple([
  ShortId,
  z.int().min(0),
  z.int().min(0),
  Elevation,
  z.int().min(0).max(15),
]);

export const AvatarsDelta = defineMessage(
  "avatars:delta",
  {
    tick: z.int().nonnegative(),
    t: EpochMs,
    avatars: z.array(DeltaAvatar),
    farAvatars: z.array(DeltaFarAvatar).optional(),
  },
  {
    direction: "s2c",
    summary: "Positions batched per tick (15 Hz). Contains only avatars that changed.",
    rate: perSecond(15),
    audience: "the whole space (phase 1) or each connection (phase 2)",
  },
);

export const AvatarJoined = defineMessage(
  "avatar:joined",
  { avatar: Avatar, t: EpochMs },
  { direction: "s2c", summary: "An avatar just entered the space.", audience: "the whole space" },
);

export const AvatarLeft = defineMessage(
  "avatar:left",
  { userId: Id, shortId: ShortId, t: EpochMs },
  {
    direction: "s2c",
    summary: "An avatar left the space (tab closed, grace period expired, removed).",
    audience: "the whole space",
  },
);

export const AvatarLookChanged = defineMessage(
  "avatar:look_changed",
  { userId: Id, look: Look, t: EpochMs },
  {
    direction: "s2c",
    summary: "A user changed their look (over REST PUT /v1/me/look).",
    audience: "the whole space",
  },
);

export const CameraView = defineMessage(
  "camera:view",
  {
    tx: Tile,
    ty: Tile,
    tw: z.int().min(1).max(1000),
    th: z.int().min(1).max(1000),
    zoomLevel: z.enum(ZOOM_LEVELS),
  },
  {
    direction: "c2s",
    summary: "The client's camera frame (phase 2, LOD). Sent on pan, zoom and window resize.",
    rate: perSecond(4),
  },
);

export const PresenceSet = defineMessage(
  "presence:set",
  {
    state: PresenceState.exclude(["offline"]),
  },
  {
    direction: "c2s",
    summary:
      "Set your own status: busy (do not disturb), away (the client has seen no input for > 10 minutes), online.",
    rate: perSecond(1),
  },
);

export const PresenceChanged = defineMessage(
  "presence:changed",
  { userId: Id, presence: Presence, t: EpochMs },
  {
    direction: "s2c",
    summary: "A user's status or activity changed (batched per tick).",
    audience: "the whole space (according to the user's privacy settings)",
  },
);

export const EmoteSend = defineMessage(
  "emote:send",
  { emoteKey: EmoteKey },
  { direction: "c2s", summary: "Show an emote above the avatar.", rate: { max: 1, perMs: 1000 } },
);

export const EmoteShown = defineMessage(
  "emote:shown",
  { userId: Id, emoteKey: EmoteKey, t: EpochMs },
  { direction: "s2c", summary: "An avatar just showed an emote.", audience: "the whole space" },
);

export const MapPingSend = defineMessage(
  "map_ping:send",
  { x: Px, y: Px },
  { direction: "c2s", summary: "Mark a point in your current room or in the lobby.", rate: perSecond(1) },
);

export const MapPingShown = defineMessage(
  "map_ping:shown",
  { x: Px, y: Px, zoneId: Id.nullable(), t: EpochMs, expiresAt: EpochMs },
  {
    direction: "s2c",
    summary: "A temporary exclamation-mark map ping.",
    audience: "joined occupants of the room or of the lobby",
  },
);

export const NpcAction = defineMessage(
  "npc:request",
  { requestId: z.uuid(), npcKey: NpcKey.optional(), request: NpcRequest },
  { direction: "c2s", summary: "Interact with the nearby NPC.", rate: perSecond(4) },
);
export const NpcState = defineMessage(
  "npc:state",
  {
    userId: Id,
    npcKey: NpcKey.optional(),
    navigating: z.boolean().optional(),
    status: NpcReply.shape.status,
  },
  { direction: "s2c", summary: "Identify the NPC and its availability.", audience: "joined space" },
);
export const NpcResult = defineMessage(
  "npc:replied",
  { requestId: z.uuid(), reply: NpcReply, error: z.string().optional() },
  { direction: "s2c", summary: "Private NPC interaction result.", audience: "requesting connection only" },
);

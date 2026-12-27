import { z } from "zod";
import {
  KNOCK_OUTCOMES,
  MEDIA_REVOKE_REASONS,
  ZONE_BLOCK_REASONS,
  ZONE_ENTRY_KINDS,
  ZONE_UNLOCK_REASONS,
} from "#src/enums.ts";
import { EpochMs, Id, MediaRoomName, Url, ZoneMode, ZonePrivacy, ZoneRhythm } from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { ClientMsgId, defineMessage } from "./define.ts";
import { ActiveMeetup } from "./world.ts";

export const ShelfSummary = named(
  "ShelfSummary",
  z.object({
    spaceItemId: Id,
    level: z.int().min(1).max(3),
    fileCount: z.int().nonnegative(),
    capacity: z.int().positive().nullable(),
    pinnedFileIds: z.array(Id).max(3),
  }),
  "Summary of the zone's document shelf, so the sidebar opens it on entering.",
);

export const ZoneContext = named(
  "ZoneContext",
  z.object({
    zoneRhythm: ZoneRhythm.nullable(),
    shelf: ShelfSummary.nullable(),
    activeMeetup: ActiveMeetup.nullable(),
    pendingKnockUserIds: z.array(Id),
  }),
);

export const ZoneEntered = defineMessage(
  "zone:entered",
  {
    zoneId: Id,
    userId: Id,
    via: z.enum(ZONE_ENTRY_KINDS),
    t: EpochMs,
    context: ZoneContext.optional(),
  },
  {
    direction: "s2c",
    summary:
      "An avatar entered a zone. The copy sent to that person includes context; chat:history and media:granted follow.",
    audience: "the whole space",
  },
);

export const ZoneLeft = defineMessage(
  "zone:left",
  { zoneId: Id, userId: Id, t: EpochMs },
  { direction: "s2c", summary: "An avatar left a zone.", audience: "the whole space" },
);

export const ZoneBlocked = defineMessage(
  "zone:blocked",
  {
    zoneId: Id,
    reason: z.enum(ZONE_BLOCK_REASONS),
    canKnock: z.boolean(),
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary:
      "World blocks the avatar at the zone boundary (treated as a wall). Sent at most once every 2 seconds per zone (proposed).",
    rate: { max: 1, perMs: 2000 },
    audience: "the blocked person",
  },
);

export const ZoneLock = defineMessage(
  "zone:lock",
  { clientMsgId: ClientMsgId },
  {
    direction: "c2s",
    summary:
      "Lock the zone you are standing in (an open zone with people in it). The zone is taken from the position the server holds.",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

export const ZoneUnlock = defineMessage(
  "zone:unlock",
  { clientMsgId: ClientMsgId, zoneId: Id.optional() },
  {
    direction: "c2s",
    summary:
      "Unlock the zone you are standing in; Owner/Admin may target a zone with zoneId when unlocking from outside.",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

export const ZoneLocked = defineMessage(
  "zone:locked",
  { zoneId: Id, byUserId: Id, t: EpochMs },
  {
    direction: "s2c",
    summary: "A zone was just locked (the map shows a padlock, also at overview zoom).",
    audience: "the whole space",
  },
);

export const ZoneUnlocked = defineMessage(
  "zone:unlocked",
  { zoneId: Id, byUserId: Id.nullable(), reason: z.enum(ZONE_UNLOCK_REASONS), t: EpochMs },
  {
    direction: "s2c",
    summary:
      "A zone was unlocked manually, when the last person left (emptied), or when no remaining occupant could unlock it (no_unlocker).",
    audience: "the whole space",
  },
);

export const ZoneAccessChanged = defineMessage(
  "zone:access_changed",
  { zoneIds: z.array(Id), t: EpochMs },
  {
    direction: "s2c",
    summary:
      "The list of private zones the recipient may enter (zone_access) just changed. Replaces the whole known list, even when the list is empty.",
    audience: "only the person whose list changed",
  },
);

export const ZoneKnock = defineMessage(
  "zone:knock",
  { clientMsgId: ClientMsgId, zoneId: Id },
  {
    direction: "c2s",
    summary:
      "Knock to enter a locked zone. The avatar must stand right at the zone boundary (≤ 2 tiles, proposed).",
    ack: true,
    rate: { max: 1, perMs: 10_000 },
  },
);

export const ZoneCancelKnock = defineMessage(
  "zone:cancel_knock",
  { zoneId: Id },
  { direction: "c2s", summary: "Cancel the pending knock.", rate: { max: 2, perMs: 1000 } },
);

export const ZoneKnocked = defineMessage(
  "zone:knocked",
  { zoneId: Id, userId: Id, displayName: z.string().max(50), expiresAt: EpochMs, t: EpochMs },
  {
    direction: "s2c",
    summary:
      'Someone knocks to enter the zone ("An muốn vào", An wants to come in). Expires after 60 seconds (proposed).',
    audience: "everyone in the zone + the person knocking",
  },
);

export const ZoneAnswer = defineMessage(
  "zone:answer",
  { clientMsgId: ClientMsgId, userId: Id, accept: z.boolean() },
  {
    direction: "c2s",
    summary: "A person in the zone answers a knock. The first answer wins.",
    ack: true,
    rate: { max: 5, perMs: 1000 },
  },
);

export const ZoneKnockAnswered = defineMessage(
  "zone:knock_answered",
  {
    zoneId: Id,
    userId: Id,
    outcome: z.enum(KNOCK_OUTCOMES),
    byUserId: Id.nullable(),
    passUntil: EpochMs.nullable(),
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary: "Outcome of a knock: accepted, declined, expired (60 seconds), cancelled.",
    audience: "everyone in the zone + the person knocking",
  },
);

export const ZoneConfigured = defineMessage(
  "zone:configured",
  { zoneId: Id, name: z.string().min(1).max(40), privacy: ZonePrivacy, mode: ZoneMode, t: EpochMs },
  {
    direction: "s2c",
    summary: "Owner/Admin renamed the zone over REST.",
    audience: "the whole space",
  },
);

export const MediaGranted = defineMessage(
  "media:granted",
  {
    mediaRoom: MediaRoomName,
    zoneId: Id.nullable(),
    url: Url,
    token: z.string().min(1),
    expiresAt: EpochMs,
    canPublish: z.boolean(),
  },
  {
    direction: "s2c",
    summary:
      "MediaToken to enter a media room: space-{spaceId} on joining the space, zone-{zoneId} on entering a zone. Expires after 10 minutes.",
    audience: "one user",
  },
);

export const MediaRenew = defineMessage(
  "media:renew",
  { mediaRoom: MediaRoomName },
  {
    direction: "c2s",
    summary:
      "Request a new MediaToken before expiry (≥ 5 minutes before, proposed). The server replies with media:granted.",
    rate: { max: 1, perMs: 10_000 },
  },
);

export const MediaRevoked = defineMessage(
  "media:revoked",
  { mediaRoom: MediaRoomName, reason: z.enum(MEDIA_REVOKE_REASONS), t: EpochMs },
  {
    direction: "s2c",
    summary: "The client must leave the media room (left the zone, the zone switched to quiet, removed).",
    audience: "one user",
  },
);

export const MediaSetPublishing = defineMessage(
  "media:set_publishing",
  { publishing: z.boolean() },
  {
    direction: "c2s",
    summary:
      "Say whether you have a microphone, camera or screen share on, so others connect to the media room only when someone in their group does.",
    rate: { max: 4, perMs: 1000 },
  },
);

export const MediaPublishingChanged = defineMessage(
  "media:publishing_changed",
  { userId: Id, publishing: z.boolean(), t: EpochMs },
  {
    direction: "s2c",
    summary: "A user turned their microphone, camera or screen share on or off (media:set_publishing).",
    audience: "the whole space",
  },
);

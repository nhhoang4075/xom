import { z } from "zod";
import { FILE_CHANGES, NOTIFICATION_KINDS } from "#src/enums.ts";
import {
  Currency,
  Dir,
  EpochMs,
  Id,
  ItemState,
  LedgerReason,
  MapKey,
  MeetupRsvpCounts,
  RadioControl,
  SpaceItem,
  Tile,
  WalletOwner,
} from "#src/primitives.ts";
import { ClientMsgId, defineMessage } from "./define.ts";
import { ActiveMeetup, MeetupBrief } from "./world.ts";

export const ItemPlaced = defineMessage(
  "item:placed",
  { spaceItem: SpaceItem, t: EpochMs },
  {
    direction: "s2c",
    summary: "A new SpaceItem appears (just bought, or taken out of storage).",
    audience: "the whole space",
  },
);

export const ItemMoved = defineMessage(
  "item:moved",
  { spaceItemId: Id, tx: Tile, ty: Tile, dir: Dir, zoneId: Id.nullable(), t: EpochMs },
  {
    direction: "s2c",
    summary: "A SpaceItem moved (moved by Owner/Admin over REST).",
    audience: "the whole space",
  },
);

export const ItemRemoved = defineMessage(
  "item:removed",
  { spaceItemId: Id, t: EpochMs },
  {
    direction: "s2c",
    summary: "A SpaceItem was stored or removed from the map.",
    audience: "the whole space",
  },
);

export const ItemSetState = defineMessage(
  "item:set_state",
  { clientMsgId: ClientMsgId, spaceItemId: Id, state: ItemState, radioControl: RadioControl.optional() },
  {
    direction: "c2s",
    summary:
      "Change the state of an item that has a function (turn the radio on/off, change the PDF page on the projector…). Nearby radio controls use radioControl for next, repeat and Owner/Admin seek; the server owns the timeline.",
    ack: true,
    rate: { max: 2, perMs: 1000 },
  },
);

export const ItemStateChanged = defineMessage(
  "item:state_changed",
  { spaceItemId: Id, state: ItemState, byUserId: Id.nullable(), t: EpochMs },
  {
    direction: "s2c",
    summary:
      "An item's state changed (the radio plays a track, the projector turns a page, the mascot changes mood, a shelf is upgraded).",
    audience: "the whole space",
  },
);

export const AreaUnlocked = defineMessage(
  "area:unlocked",
  { areaKey: MapKey, questId: Id.nullable(), t: EpochMs },
  {
    direction: "s2c",
    summary:
      "An area was just unlocked: remove the blocking wall, remove the construction site cover, launch fireworks.",
    audience: "the whole space",
  },
);

export const QuestProgressed = defineMessage(
  "quest:progressed",
  {
    questId: Id,
    progress: z.record(z.string(), z.number()),
    target: z.record(z.string(), z.number()),
    completed: z.boolean(),
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary: "Quest/build progress changed. Coalesced to at most once every 5 seconds per quest (proposed).",
    rate: { max: 1, perMs: 5000 },
    audience: "user scope: that user; space scope: the whole space",
  },
);

export const SpaceLevelChanged = defineMessage(
  "space:level_changed",
  { spaceLevel: z.int().min(1).max(4), t: EpochMs },
  { direction: "s2c", summary: "The space level went up.", audience: "the whole space" },
);

export const WalletChanged = defineMessage(
  "wallet:changed",
  {
    owner: WalletOwner,
    ownerId: Id,
    currency: Currency,
    balance: z.int(),
    delta: z.int(),
    reason: LedgerReason,
    ledgerEntryId: Id,
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary: "A wallet balance changed. User wallet: only that user. Space fund: the whole space.",
    audience: "that user or the whole space",
  },
);

export const FilesChanged = defineMessage(
  "files:changed",
  {
    zoneId: Id.nullable(),
    fileId: Id,
    change: z.enum(FILE_CHANGES),
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary:
      "The cabinet or a shelf changed (add, delete, pin, unpin). The client reloads the list over REST.",
    audience: "cabinet: the whole space; shelf: people who can enter the zone",
  },
);

export const MeetupStarting = defineMessage(
  "meetup:starting",
  { meetup: MeetupBrief, t: EpochMs },
  {
    direction: "s2c",
    summary: 'Reminder 10 minutes before the start time, with a "Đi tới" (go there) button.',
    audience: "online users who answered yes/maybe",
  },
);

export const MeetupStarted = defineMessage(
  "meetup:started",
  { meetup: ActiveMeetup, t: EpochMs },
  {
    direction: "s2c",
    summary:
      "The meetup started: a sign on the map in the hosting zone. Sent again when what the recipient may see of a live meetup changes; it replaces the known entry with the same meetupId.",
    audience: "the whole space; people who may not view the meetup get a null title and hostId",
  },
);

export const MeetupChanged = defineMessage(
  "meetup:changed",
  {},
  {
    direction: "s2c",
    summary: "Reload the authorized meetup list over REST after a create, update or cancellation.",
    audience: "the whole space; no meetup identifiers or details",
  },
);

export const MeetupRsvpChanged = defineMessage(
  "meetup:rsvp_changed",
  { meetupId: Id, counts: MeetupRsvpCounts },
  {
    direction: "s2c",
    summary: "The meetup RSVP answer counts changed.",
    audience: "the whole space",
  },
);

export const MeetupEnded = defineMessage(
  "meetup:ended",
  { meetupId: Id, zoneId: Id.nullable(), t: EpochMs },
  { direction: "s2c", summary: "The meetup ended: the sign is removed.", audience: "the whole space" },
);

export const ThanksSend = defineMessage(
  "thanks:send",
  { clientMsgId: ClientMsgId, toUserId: Id, fileId: Id.optional() },
  {
    direction: "c2s",
    summary:
      "Thank a person (a file can be attached). The server computes the validity rules and the reward cap.",
    ack: true,
    rate: { max: 5, perMs: 60_000 },
  },
);

export const ThanksGiven = defineMessage(
  "thanks:given",
  { thanksId: Id, fromUserId: Id, toUserId: Id, fileId: Id.nullable(), t: EpochMs },
  {
    direction: "s2c",
    summary: "A thank-you was just sent (heart effect).",
    audience: "the two people + people in the same zone",
  },
);

export const NotificationCreated = defineMessage(
  "notification:created",
  {
    notification: z.object({
      notificationId: Id,
      kind: z.enum(NOTIFICATION_KINDS),
      data: z.record(z.string(), z.unknown()),
      t: EpochMs,
    }),
    unreadCount: z.int().nonnegative(),
  },
  { direction: "s2c", summary: "A new notification for the user (bell).", audience: "that user (every tab)" },
);

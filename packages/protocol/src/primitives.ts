import { z } from "zod";
import {
  ACTIVITIES,
  CHAT_CHANNELS,
  CURRENCIES,
  DIRS,
  ERROR_CODES,
  ITEM_FUNCTIONS,
  ITEM_KINDS,
  LEDGER_REASONS,
  PRESENCE_STATES,
  RHYTHM_PHASES,
  RHYTHMS,
  ROLES,
  WALLET_OWNERS,
  ZONE_MODES,
  ZONE_PRIVACIES,
} from "./enums.ts";
import { named } from "./registry.ts";
import { TIMEZONE_ALIASES, TIMEZONES } from "./timezones.ts";

export const Id = z.uuid({ version: "v7" });
export type Id = z.infer<typeof Id>;
export const PushDeliveryId = z.string().min(1).max(256);
export type PushDeliveryId = z.infer<typeof PushDeliveryId>;

export const IsoDateTime = z.iso.datetime();
export const IsoDate = z.iso.date();
export const EpochMs = z.int().nonnegative();

export const MeetupRsvpCounts = named(
  "MeetupRsvpCounts",
  z.object({
    yes: z.int().nonnegative(),
    maybe: z.int().nonnegative(),
    no: z.int().nonnegative(),
  }),
  "Counts of meetup responses by answer.",
);
export type MeetupRsvpCounts = z.output<typeof MeetupRsvpCounts>;

export const Px = z.int().min(0).max(1_000_000);
export const Tile = z.int().min(0).max(10_000);
export const Elevation = z.int().min(0);

export const StaticKey = z
  .string()
  .regex(/^[a-z][a-z0-9_]*$/)
  .max(64);
export const MapKey = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(64);
export const Handle = z.string().regex(/^[a-z0-9_]{3,30}$/);
export const DisplayName = z.string().trim().min(1).max(50);
export const PhotoKey = z.string().min(1).max(256);
export const Slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .min(3)
  .max(40);
export const EmoteKey = StaticKey;
export const ReactionEmoji = z.string().min(1).max(16);
export const Url = z.url();

export const Dir = z.enum(DIRS);
export const Role = z.enum(ROLES);
export const ZonePrivacy = z.enum(ZONE_PRIVACIES);
export const ZoneMode = z.enum(ZONE_MODES);
export const PresenceState = z.enum(PRESENCE_STATES);
export const Activity = z.enum(ACTIVITIES);
export const Currency = z.enum(CURRENCIES);
export const WalletOwner = z.enum(WALLET_OWNERS);
export const LedgerReason = z.enum(LEDGER_REASONS);
export const Rhythm = z.enum(RHYTHMS);
export const ZoneRhythmKind = z.enum(["25_5", "50_10"]);
export const RhythmPhase = z.enum(RHYTHM_PHASES);
export const ChatChannel = z.enum(CHAT_CHANNELS);
export const ItemKind = z.enum(ITEM_KINDS);
export const ItemFunction = z.enum(ITEM_FUNCTIONS);
export const ErrorCode = named("ErrorCode", z.enum(ERROR_CODES), "Shared error codes for REST and realtime.");
export type ErrorCode = z.output<typeof ErrorCode>;

export const LookVariant = z.string().regex(/^[0-9]{2}$/);

export const LookPart = named(
  "LookPart",
  z.object({ itemKey: StaticKey, variant: LookVariant }),
  "The choice for a layer that has color variants: the style (`itemKey`) and the variant number (`variant`, two digits).",
);
export type LookPart = z.infer<typeof LookPart>;

export const Look = named(
  "Look",
  z.object({
    body: z.object({ itemKey: StaticKey }),
    outfit: LookPart,
    hair: LookPart.nullable(),
  }),
  "Avatar look: `body` (body with eyes, three skin tones), `outfit` (clothing), `hair` (hair, null means bald).",
);
export type Look = z.infer<typeof Look>;

export const Presence = named(
  "Presence",
  z.object({ state: PresenceState, activity: Activity.nullable() }),
  "User status: online/away/busy/offline, with an activity if there is one.",
);
export type Presence = z.infer<typeof Presence>;

export const ErrorBody = named(
  "ErrorBody",
  z.object({
    error: z.object({
      code: ErrorCode,
      message: z.string(),
      details: z.record(z.string(), z.unknown()).optional(),
      requestId: z.string().optional(),
      retryAfterMs: z.int().nonnegative().optional(),
    }),
  }),
  "Common error shape of every REST endpoint.",
);
export type ErrorBody = z.infer<typeof ErrorBody>;

export const Cursor = z.string().min(1).max(512);
export const CursorQuery = z.object({
  cursor: Cursor.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export function page<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), nextCursor: Cursor.nullable() });
}

export const UserSummary = named(
  "UserSummary",
  z.object({
    userId: Id,
    handle: Handle,
    displayName: DisplayName,
    photoKey: PhotoKey.nullable(),
  }),
);
export type UserSummary = z.infer<typeof UserSummary>;

export const ZoneRhythm = named(
  "ZoneRhythm",
  z.object({
    zoneId: Id,
    rhythm: ZoneRhythmKind,
    startedAt: EpochMs,
    startedBy: Id,
    phase: RhythmPhase,
    phaseEndsAt: EpochMs,
    participantIds: z.array(Id),
  }),
);
export type ZoneRhythm = z.infer<typeof ZoneRhythm>;

export const RadioRepeatMode = z.enum(["all", "one", "off"]);
export type RadioRepeatMode = z.infer<typeof RadioRepeatMode>;
const radioTrackId = z.union([Id, z.literal("chill-lofi")]);
export const RadioControl = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("select"), trackId: radioTrackId }),
  z.strictObject({ action: z.literal("next") }),
  z.strictObject({ action: z.literal("repeat"), mode: RadioRepeatMode }),
  z.strictObject({
    action: z.literal("seek"),
    trackId: radioTrackId,
    offsetMs: z.int().min(0).max(900_000),
  }),
]);
export type RadioControl = z.infer<typeof RadioControl>;

export const ItemState = named(
  "ItemState",
  z.discriminatedUnion("function", [
    z.object({
      function: z.literal("radio"),
      playing: z.boolean(),
      stationKey: StaticKey,
      repeatMode: RadioRepeatMode.optional(),
      repeatIndex: z.int().min(0).max(20).optional(),
      endsAt: EpochMs.optional(),
      startedAt: EpochMs.nullable(),
      volume: z.int().min(0).max(100),
      playlistRevision: z
        .string()
        .regex(/^[a-f0-9]{32}$/)
        .optional(),
    }),
    z.object({
      function: z.literal("projector"),
      fileId: Id.nullable(),
      page: z.int().min(1).nullable(),
      sharingUserId: Id.nullable(),
    }),
    z.object({
      function: z.literal("recorder"),
      recording: z.boolean(),
      startedAt: EpochMs.nullable(),
    }),
    z.object({
      function: z.literal("mascot"),
      mood: z.enum(["sleepy", "calm", "happy", "excited"]),
    }),
    z.object({
      function: z.literal("shelf"),
      level: z.int().min(1).max(3),
      fileCount: z.int().nonnegative(),
    }),
  ]),
  "Mutable state of a SpaceItem that has a function (radio, projector, recorder, mascot, shelf).",
);
export type ItemState = z.infer<typeof ItemState>;

export const SpaceItem = named(
  "SpaceItem",
  z.object({
    spaceItemId: Id,
    itemKey: StaticKey,
    function: ItemFunction.nullable(),
    tx: Tile.nullable(),
    ty: Tile.nullable(),
    dir: Dir,
    zoneId: Id.nullable(),
    stored: z.boolean(),
    level: z.int().min(1).max(3),
    builtin: z.boolean(),
    placedBy: Id.nullable(),
    state: ItemState.nullable(),
  }),
);
export type SpaceItem = z.infer<typeof SpaceItem>;

export const ZoneSettings = z.object({
  zoneId: Id,
  mapKey: MapKey,
  name: z.string().trim().min(1).max(40),
  privacy: ZonePrivacy,
  mode: ZoneMode,
});

export const WalletBalance = named(
  "WalletBalance",
  z.object({ owner: WalletOwner, ownerId: Id, currency: Currency, balance: z.int() }),
);
export type WalletBalance = z.output<typeof WalletBalance>;

export const ChatText = z.string().trim().max(2000);
export const MAX_CHAT_MENTIONS = 10;
export const ChatMentions = z.array(Id).max(MAX_CHAT_MENTIONS);
export const MediaRoomName = z.string().regex(/^(space|zone)-[0-9a-f-]{36}$/);

export type TimeZoneName = (typeof TIMEZONES)[number];

const timeZoneNames = new Set<string>(TIMEZONES);
const timeZoneAliases = new Map<string, TimeZoneName>(Object.entries(TIMEZONE_ALIASES));
const timeZonesByLowerName = new Map<string, TimeZoneName>([
  ...TIMEZONES.map((name): [string, TimeZoneName] => [name.toLowerCase(), name]),
  ...[...timeZoneAliases].map(([alias, name]): [string, TimeZoneName] => [alias.toLowerCase(), name]),
]);

export function canonicalTimeZone(name: string): TimeZoneName | null {
  if (timeZoneNames.has(name)) return name as TimeZoneName;
  return timeZoneAliases.get(name) ?? null;
}

export function matchTimeZone(name: string): TimeZoneName | null {
  return timeZonesByLowerName.get(name.toLowerCase()) ?? null;
}

export const TimeZone = named(
  "TimeZone",
  z
    .string()
    .min(1)
    .max(64)
    .overwrite((name) => canonicalTimeZone(name) ?? name)
    .refine((name) => timeZoneNames.has(name), "Unknown IANA time zone."),
  "IANA time zone name from the fixed list in timezones.ts; an alias is turned into its canonical name. Unknown names are rejected.",
);

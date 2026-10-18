import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, jsonb, timestamps, tstz } from "./_common.ts";
import { files } from "./collab.ts";
import {
  focusEndReasonEnum,
  questKindEnum,
  questScopeEnum,
  rhythmEnum,
  streakKindEnum,
  treeStateEnum,
} from "./enums.ts";
import { users } from "./identity.ts";
import { spaces, zones } from "./space.ts";

/** One FocusSession: start -> stop. At most one open session per user. */
export const focusSessions = pgTable(
  "focus_sessions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    // zone at start; joined a ZoneRhythm if rhythm came from the zone
    zoneId: uuid("zone_id"),
    rhythm: rhythmEnum("rhythm").notNull().default("free"),
    startedAt: tstz("started_at").notNull().defaultNow(),
    // last FocusCheck answer (or start); session ends here if a check is missed
    lastConfirmedAt: tstz("last_confirmed_at").notNull().defaultNow(),
    endedAt: tstz("ended_at"),
    endReason: focusEndReasonEnum("end_reason"),
    // credited seconds (server computed at end)
    focusedSeconds: integer("focused_seconds"),
    // P1 optional camera focus measure: seconds only, never images
    cameraFocusSeconds: integer("camera_focus_seconds"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("focus_sessions_one_open_per_user").on(t.userId).where(sql`${t.endedAt} IS NULL`),
    index("focus_sessions_user_time_idx").on(t.userId, t.startedAt.desc().nullsFirst()),
    index("focus_sessions_space_time_idx").on(t.spaceId, t.startedAt),
    foreignKey({
      name: "focus_sessions_zone_same_space_fk",
      columns: [t.zoneId, t.spaceId],
      foreignColumns: [zones.id, zones.spaceId],
    }).onDelete("cascade"),
    check("focus_sessions_end_pair", sql`(${t.endedAt} IS NULL) = (${t.endReason} IS NULL)`),
    check("focus_sessions_time_order", sql`${t.endedAt} IS NULL OR ${t.endedAt} >= ${t.startedAt}`),
    check("focus_sessions_confirmed_order", sql`${t.lastConfirmedAt} >= ${t.startedAt}`),
    check("focus_sessions_seconds", sql`${t.focusedSeconds} IS NULL OR ${t.focusedSeconds} >= 0`),
  ],
);

/** Raw presence of an avatar inside a zone: source for gatherings and attendance. */
export const zoneVisits = pgTable(
  "zone_visits",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    zoneId: uuid("zone_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    enteredAt: tstz("entered_at").notNull().defaultNow(),
    leftAt: tstz("left_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("zone_visits_zone_time_idx").on(t.zoneId, t.enteredAt),
    index("zone_visits_user_time_idx").on(t.userId, t.enteredAt.desc().nullsFirst()),
    index("zone_visits_open_idx").on(t.zoneId).where(sql`${t.leftAt} IS NULL`),
    uniqueIndex("zone_visits_one_open_per_user_space")
      .on(t.userId, t.spaceId)
      .where(sql`${t.leftAt} IS NULL`),
    foreignKey({
      name: "zone_visits_zone_same_space_fk",
      columns: [t.zoneId, t.spaceId],
      foreignColumns: [zones.id, zones.spaceId],
    }).onDelete("cascade"),
    check("zone_visits_time_order", sql`${t.leftAt} IS NULL OR ${t.leftAt} >= ${t.enteredAt}`),
  ],
);

/** >= 3 members in one zone for >= 30 minutes (computed by worker). */
export const gatherings = pgTable(
  "gatherings",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    zoneId: uuid("zone_id").notNull(),
    startedAt: tstz("started_at").notNull(),
    endedAt: tstz("ended_at"),
    peakMembers: smallint("peak_members").notNull(),
    ...timestamps(),
  },
  (t) => [
    index("gatherings_zone_time_idx").on(t.zoneId, t.startedAt),
    index("gatherings_space_time_idx").on(t.spaceId, t.startedAt.desc().nullsFirst()),
    uniqueIndex("gatherings_one_open_per_zone").on(t.zoneId).where(sql`${t.endedAt} IS NULL`),
    foreignKey({
      name: "gatherings_zone_same_space_fk",
      columns: [t.zoneId, t.spaceId],
      foreignColumns: [zones.id, zones.spaceId],
    }).onDelete("cascade"),
    check("gatherings_time_order", sql`${t.endedAt} IS NULL OR ${t.endedAt} >= ${t.startedAt}`),
    check("gatherings_peak", sql`${t.peakMembers} >= 3`),
  ],
);

export const gatheringMembers = pgTable(
  "gathering_members",
  {
    gatheringId: uuid("gathering_id")
      .notNull()
      .references(() => gatherings.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joinedAt: tstz("joined_at").notNull(),
    leftAt: tstz("left_at"),
    presentSeconds: integer("present_seconds").notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    primaryKey({ columns: [t.gatheringId, t.userId] }),
    index("gathering_members_user_idx").on(t.userId),
    check("gathering_members_seconds", sql`${t.presentSeconds} >= 0`),
  ],
);

/** A user thanks another (optionally for a file). */
export const thanks = pgTable(
  "thanks",
  {
    id: id(),
    spaceId: uuid("space_id").references(() => spaces.id, { onDelete: "cascade" }),
    fromUserId: uuid("from_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toUserId: uuid("to_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    fileId: uuid("file_id").references(() => files.id, { onDelete: "set null" }),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    index("thanks_to_time_idx").on(t.toUserId, t.createdAt.desc().nullsFirst()),
    index("thanks_from_time_idx").on(t.fromUserId, t.createdAt.desc().nullsFirst()),
    index("thanks_space_time_idx").on(t.spaceId, t.createdAt.desc().nullsFirst()),
    check("thanks_not_self", sql`${t.fromUserId} <> ${t.toUserId}`),
    check("thanks_note_len", sql`${t.note} IS NULL OR char_length(${t.note}) <= 280`),
  ],
);

/** solo: user_id only. pair: user_id < partner_id. "Day" = Asia/Ho_Chi_Minh date. */
export const streaks = pgTable(
  "streaks",
  {
    id: id(),
    kind: streakKindEnum("kind").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    partnerId: uuid("partner_id").references(() => users.id, { onDelete: "cascade" }),
    current: integer("current").notNull().default(0),
    best: integer("best").notNull().default(0),
    lastDay: date("last_day"),
    freezesLeft: smallint("freezes_left").notNull().default(1),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("streaks_solo_key").on(t.userId).where(sql`${t.kind} = 'solo'`),
    uniqueIndex("streaks_pair_key").on(t.userId, t.partnerId).where(sql`${t.kind} = 'pair'`),
    index("streaks_partner_idx").on(t.partnerId).where(sql`${t.partnerId} IS NOT NULL`),
    check(
      "streaks_shape",
      sql`(${t.kind} = 'solo' AND ${t.partnerId} IS NULL) OR (${t.kind} = 'pair' AND ${t.userId} < ${t.partnerId})`,
    ),
    check("streaks_numbers", sql`${t.current} >= 0 AND ${t.best} >= ${t.current} AND ${t.freezesLeft} >= 0`),
  ],
);

/** A quest instance (definitions live in code by quest_key). Build = space quest that unlocks an area. */
export const quests = pgTable(
  "quests",
  {
    id: id(),
    questKey: text("quest_key").notNull(),
    scope: questScopeEnum("scope").notNull(),
    kind: questKindEnum("kind").notNull(),
    spaceId: uuid("space_id").references(() => spaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    partnerId: uuid("partner_id").references(() => users.id, { onDelete: "cascade" }),
    // Build: Tiled layer `area:<key>` it unlocks
    areaKey: text("area_key"),
    // { metric: target } e.g. { "xu": 1500, "focus_minutes": 3000 }
    goal: jsonb<Record<string, number>>("goal").notNull(),
    rewardXu: integer("reward_xu").notNull().default(0),
    startsAt: tstz("starts_at").notNull(),
    endsAt: tstz("ends_at"),
    completedAt: tstz("completed_at"),
    ...timestamps(),
  },
  (t) => [
    index("quests_space_idx")
      .on(t.spaceId, t.startsAt.desc().nullsFirst())
      .where(sql`${t.spaceId} IS NOT NULL`),
    index("quests_user_idx").on(t.userId, t.startsAt.desc().nullsFirst()).where(sql`${t.userId} IS NOT NULL`),
    uniqueIndex("quests_build_area_key").on(t.spaceId, t.areaKey).where(sql`${t.kind} = 'build'`),
    check("quests_key_format", sql`${t.questKey} ~ '^[a-z0-9_]+$'`),
    check(
      "quests_scope_shape",
      sql`(${t.scope} = 'user' AND ${t.userId} IS NOT NULL AND ${t.partnerId} IS NULL)
       OR (${t.scope} = 'pair' AND ${t.userId} < ${t.partnerId})
       OR (${t.scope} = 'space' AND ${t.spaceId} IS NOT NULL AND ${t.userId} IS NULL AND ${t.partnerId} IS NULL)`,
    ),
    check(
      "quests_build_shape",
      sql`(${t.kind} = 'build') = (${t.areaKey} IS NOT NULL) AND (${t.kind} <> 'build' OR ${t.scope} = 'space')`,
    ),
    check("quests_reward_nonneg", sql`${t.rewardXu} >= 0`),
  ],
);

/** Progress per quest per metric. */
export const questProgress = pgTable(
  "quest_progress",
  {
    questId: uuid("quest_id")
      .notNull()
      .references(() => quests.id, { onDelete: "cascade" }),
    metric: text("metric").notNull(),
    value: bigint("value", { mode: "number" }).notNull().default(0),
    ...timestamps(),
  },
  (t) => [
    primaryKey({ columns: [t.questId, t.metric] }),
    check("quest_progress_metric_format", sql`${t.metric} ~ '^[a-z0-9_]+$'`),
    check("quest_progress_value_nonneg", sql`${t.value} >= 0`),
  ],
);

/** Space areas that are unlocked (no row = locked; Lobby is always open). Group: Space. */
export const spaceAreas = pgTable(
  "space_areas",
  {
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    // Tiled layer `area:<key>` without the prefix
    areaKey: text("area_key").notNull(),
    unlockedAt: tstz("unlocked_at").notNull().defaultNow(),
    questId: uuid("quest_id").references(() => quests.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.spaceId, t.areaKey] }),
    check("space_areas_key_format", sql`${t.areaKey} ~ '^[a-z0-9-]+$'`),
  ],
);

/** One tree per FocusSession >= 25 minutes, in the space garden. */
export const trees = pgTable(
  "trees",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    focusSessionId: uuid("focus_session_id")
      .notNull()
      .references(() => focusSessions.id, { onDelete: "cascade" }),
    species: text("species").notNull(),
    state: treeStateEnum("state").notNull().default("growing"),
    tx: integer("tx"),
    ty: integer("ty"),
    grownAt: tstz("grown_at"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("trees_focus_session_key").on(t.focusSessionId),
    index("trees_space_idx").on(t.spaceId, t.createdAt),
    index("trees_user_idx").on(t.userId),
    check("trees_tile_pair", sql`(${t.tx} IS NULL) = (${t.ty} IS NULL)`),
  ],
);

export const guestbookEntries = pgTable(
  "guestbook_entries",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    deletedAt: tstz("deleted_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("guestbook_entries_space_idx").on(
      t.spaceId,
      t.createdAt.desc().nullsFirst(),
      t.id.desc().nullsFirst(),
    ),
    check("guestbook_entries_body_len", sql`char_length(${t.body}) BETWEEN 1 AND 500`),
  ],
);

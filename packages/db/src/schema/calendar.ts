import type { MeetupException } from "@xom/core/rules";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, jsonb, timestamps, tstz } from "./_common.ts";
import { meetupKindEnum, meetupVisibilityEnum, rsvpAnswerEnum } from "./enums.ts";
import { users } from "./identity.ts";
import { spaces, zones } from "./space.ts";

export const meetups = pgTable(
  "meetups",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    zoneId: uuid("zone_id"),
    hostId: uuid("host_id")
      .notNull()
      .references(() => users.id),
    title: text("title").notNull(),
    description: text("description"),
    kind: meetupKindEnum("kind").notNull().default("other"),
    visibility: meetupVisibilityEnum("visibility").notNull().default("members"),
    startsAt: tstz("starts_at").notNull(),
    endsAt: tstz("ends_at").notNull(),
    rrule: text("rrule"),
    timezone: text("timezone").notNull().default("Asia/Ho_Chi_Minh"),
    seriesStartsAt: tstz("series_starts_at"),
    seriesEndsAt: tstz("series_ends_at"),
    exceptions: jsonb<readonly MeetupException[]>("exceptions").notNull().default(sql`'[]'::jsonb`),
    reserveZone: boolean("reserve_zone").notNull().default(false),
    timeSetAt: tstz("time_set_at"),
    notesDocName: text("notes_doc_name"),
    createNotes: boolean("create_notes").notNull().default(false),
    cancelledAt: tstz("cancelled_at"),
    ...timestamps(),
  },
  (t) => [
    index("meetups_space_time_idx").on(t.spaceId, t.startsAt),
    index("meetups_zone_time_idx").on(t.zoneId, t.startsAt).where(sql`${t.zoneId} IS NOT NULL`),
    index("meetups_host_idx").on(t.hostId),
    foreignKey({
      name: "meetups_zone_same_space_fk",
      columns: [t.zoneId, t.spaceId],
      foreignColumns: [zones.id, zones.spaceId],
    }),
    check("meetups_time_order", sql`${t.endsAt} > ${t.startsAt}`),
    check("meetups_title_len", sql`char_length(${t.title}) BETWEEN 1 AND 120`),
    check("meetups_reserve_needs_zone", sql`NOT ${t.reserveZone} OR ${t.zoneId} IS NOT NULL`),
    check("meetups_series_start", sql`${t.seriesStartsAt} IS NULL OR ${t.seriesStartsAt} <= ${t.startsAt}`),
    check("meetups_exceptions_array", sql`jsonb_typeof(${t.exceptions}) = 'array'`),
    check("meetups_exceptions_need_rrule", sql`${t.rrule} IS NOT NULL OR ${t.exceptions} = '[]'::jsonb`),
    check("meetups_series_end", sql`${t.seriesEndsAt} IS NULL OR ${t.seriesEndsAt} >= ${t.endsAt}`),
  ],
);

export const meetupRsvps = pgTable(
  "meetup_rsvps",
  {
    meetupId: uuid("meetup_id")
      .notNull()
      .references(() => meetups.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    answer: rsvpAnswerEnum("answer"),
    invited: boolean("invited").notNull().default(false),
    ...timestamps(),
  },
  (t) => [
    primaryKey({ columns: [t.meetupId, t.userId] }),
    index("meetup_rsvps_user_idx").on(t.userId),
    check("meetup_rsvps_has_meaning", sql`${t.answer} IS NOT NULL OR ${t.invited}`),
  ],
);

export const meetupAttendance = pgTable(
  "meetup_attendance",
  {
    meetupId: uuid("meetup_id")
      .notNull()
      .references(() => meetups.id, { onDelete: "cascade" }),
    occurrenceStartsAt: tstz("occurrence_starts_at").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    firstEnteredAt: tstz("first_entered_at").notNull(),
    presentSeconds: integer("present_seconds").notNull().default(0),
    onTime: boolean("on_time").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.meetupId, t.occurrenceStartsAt, t.userId] }),
    index("meetup_attendance_user_idx").on(t.userId),
    check("meetup_attendance_seconds", sql`${t.presentSeconds} >= 0`),
  ],
);

export const calendarFeeds = pgTable(
  "calendar_feeds",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    revokedAt: tstz("revoked_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("calendar_feeds_token_hash_key").on(t.tokenHash),
    uniqueIndex("calendar_feeds_active_user_key").on(t.userId).where(sql`${t.revokedAt} IS NULL`),
  ],
);

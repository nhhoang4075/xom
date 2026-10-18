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
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, timestamps, tstz } from "./_common.ts";
import { meetupKindEnum, meetupVisibilityEnum, rsvpAnswerEnum } from "./enums.ts";
import { users } from "./identity.ts";
import { spaces, zones } from "./space.ts";

/**
 * Bảng `meetups`: một Meetup (sự kiện) trên lịch của xóm. Ghi bởi api.
 * Sự kiện lặp lưu một `rrule`, các lần (occurrence) được trải ra trong code.
 * - `starts_at` / `ends_at`: lần đầu tiên (kết thúc sau bắt đầu)
 * - `rrule`: RRULE theo RFC 5545, tính theo `timezone` (mặc định `Asia/Ho_Chi_Minh`); `series_ends_at`: thời điểm muộn nhất có thể có lần nào đó (null = mãi mãi)
 * - `zone_id`: zone tổ chức (cùng `space_id`); `reserve_zone`: giữ chỗ zone trong giờ sự kiện, cần có `zone_id`
 * - `visibility`: members / invited; `notes_doc_name`: tên CollabDoc làm biên bản
 * - `cancelled_at`: đã huỷ
 */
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
    // first occurrence
    startsAt: tstz("starts_at").notNull(),
    endsAt: tstz("ends_at").notNull(),
    // RFC 5545 RRULE, evaluated in `timezone`
    rrule: text("rrule"),
    timezone: text("timezone").notNull().default("Asia/Ho_Chi_Minh"),
    // last moment any occurrence can happen (null = forever); lets "upcoming" queries skip ended series
    seriesEndsAt: tstz("series_ends_at"),
    // reserve the zone during the meetup ("Đang có lịch: …")
    reserveZone: boolean("reserve_zone").notNull().default(false),
    // collab note used as minutes (name in collab_docs)
    notesDocName: text("notes_doc_name"),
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
    check("meetups_series_end", sql`${t.seriesEndsAt} IS NULL OR ${t.seriesEndsAt} >= ${t.endsAt}`),
  ],
);

/**
 * Bảng `meetup_rsvps`: câu trả lời (Rsvp) của một user cho cả chuỗi sự kiện (khoá chính `(meetup_id, user_id)`). Ghi bởi api.
 * Với sự kiện `invited`, danh sách mời là các dòng có `invited = true` (`answer` null cho tới khi trả lời).
 */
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

/**
 * Bảng `meetup_attendance`: ai thật sự có mặt (Attendance) ở từng lần của sự kiện, worker tính từ `zone_visits`. Ghi bởi worker.
 * Khoá chính `(meetup_id, occurrence_starts_at, user_id)`; `on_time`: đến đúng giờ; `present_seconds`: số giây có mặt.
 */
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

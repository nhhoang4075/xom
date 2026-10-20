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

/**
 * Bảng `focus_sessions`: một FocusSession, từ lúc bấm "Bắt đầu tập trung" tới khi dừng. Ghi bởi world.
 * - mỗi user tối đa một phiên đang mở (index duy nhất từng phần `ended_at IS NULL`)
 * - `rhythm`: nhịp (free / 25_5 / 50_10); `zone_id`: zone lúc bắt đầu (cùng `space_id`)
 * - `last_confirmed_at`: lần trả lời hỏi thăm (FocusCheck) gần nhất; bỏ lỡ thì phiên kết thúc ở mốc này
 * - `ended_at` và `end_reason` cùng null hoặc cùng có
 * - `focused_seconds`: số giây được tính, do server tính khi kết thúc
 * - `camera_focus_seconds`: đo tập trung bằng camera (tuỳ chọn, P1), chỉ lưu số giây, không lưu hình
 */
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

/**
 * Bảng `zone_visits`: một ZoneVisit, một lần avatar ở trong một zone từ lúc vào đến lúc ra. Dữ liệu gốc để tính tụ họp (Gathering) và điểm danh. Ghi bởi world.
 * `left_at` null = đang ở trong; mỗi user chỉ một lần đang mở trong một xóm.
 * `last_seen_at`: lần cuối world xác nhận lượt còn mở (cập nhật theo lô); khi world khởi động lại, `left_at = last_seen_at`.
 */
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
    lastSeenAt: tstz("last_seen_at").notNull().defaultNow(),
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

/**
 * Bảng `gatherings`: một Gathering (tụ họp), khi từ 3 thành viên cùng ở một zone từ 30 phút trở lên. Worker tính và ghi.
 * `peak_members` (>= 3) là số người đông nhất; mỗi zone chỉ một tụ họp đang mở (`ended_at IS NULL`).
 */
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

/**
 * Bảng `gathering_members`: ai tham gia một tụ họp (khoá chính `(gathering_id, user_id)`), vào/ra lúc nào và có mặt bao nhiêu giây (`present_seconds`). Ghi bởi worker.
 */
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

/**
 * Bảng `thanks`: một lần Thanks (cảm ơn) từ user này tới user khác, có thể kèm một file và ghi chú (<= 280 ký tự). Không tự cảm ơn mình (CHECK). Ghi bởi world.
 */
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

/**
 * Bảng `streaks`: Streak (chuỗi ngày liên tiếp có hoạt động). "Ngày" theo múi giờ `Asia/Ho_Chi_Minh`. Ghi bởi worker.
 * - `solo`: chỉ có `user_id`; `pair`: có thêm `partner_id` và luôn `user_id < partner_id`
 * - `current`, `best`: chuỗi hiện tại và dài nhất (`best >= current`); `last_day`: ngày hoạt động cuối
 * - `freezes_left`: số phiếu nghỉ (StreakFreeze) còn lại
 */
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

/**
 * Bảng `quests`: một nhiệm vụ cụ thể (Quest); định nghĩa nằm trong code theo `quest_key`. Ghi bởi worker.
 * - `scope`: `user` · `pair` · `space` quyết định cột nào được điền (`user_id`, `partner_id`, `space_id`)
 * - `kind = 'build'` (công trình) luôn thuộc phạm vi `space` và có `area_key` là khu (`area:<key>` trong Tiled) sẽ mở; mỗi `(space_id, area_key)` chỉ một công trình
 * - `goal`: mục tiêu theo từng chỉ số, ví dụ `{ "coins": 1500, "focus_minutes": 3000 }`
 * - `reward_coins`; `completed_at` đặt khi đủ mục tiêu (thưởng và mở khu tự động)
 */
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
    // { metric: target } e.g. { "coins": 1500, "focus_minutes": 3000 }
    goal: jsonb<Record<string, number>>("goal").notNull(),
    rewardCoins: integer("reward_coins").notNull().default(0),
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
    check("quests_reward_nonneg", sql`${t.rewardCoins} >= 0`),
  ],
);

/**
 * Bảng `quest_progress`: tiến độ của một nhiệm vụ theo từng chỉ số (khoá chính `(quest_id, metric)`), `value` không âm. Ghi bởi worker.
 */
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

/**
 * Bảng `space_areas`: các khu (Area) đã mở của xóm (khoá chính `(space_id, area_key)`). Không có dòng nghĩa là khu còn khoá; Sảnh luôn mở. Ghi bởi worker.
 * `area_key` là tên layer Tiled `area:<key>` bỏ tiền tố; `quest_id` là công trình đã mở khu.
 */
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

/**
 * Bảng `trees`: một cây trong vườn (Garden) của xóm, mỗi FocusSession từ 25 phút trồng một cây (duy nhất theo `focus_session_id`). Ghi bởi worker.
 * `state`: growing / grown / wilted; `tx`, `ty` là ô đặt cây (cùng null hoặc cùng có).
 */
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

/**
 * Bảng `guestbook_entries`: một lời nhắn trong sổ lưu bút (Guestbook) của xóm công khai (1-500 ký tự). `deleted_at` là xoá mềm. Ghi bởi api.
 */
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

import { sql } from "drizzle-orm";
import { check, index, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, tstz } from "./_common.ts";
import { reportReasonEnum, reportStateEnum, reportTargetEnum } from "./enums.ts";
import { users } from "./identity.ts";
import { spaces } from "./space.ts";

/**
 * Bảng `reports`: một Report (báo cáo vi phạm) với bất kỳ thứ gì báo cáo được. Ghi bởi api.
 * - `target_kind` + `target_id`: đa hình, `target_id` không có khoá ngoại vì đích nằm ở nhiều bảng và có thể bị xoá mềm
 * - `space_id`: có khi đích thuộc một xóm, để Owner/Admin xóm đó xét
 * - mỗi `(reporter_id, target_kind, target_id)` chỉ báo cáo một lần
 * - `state`: open / resolved / dismissed; `resolved_at` có khi và chỉ khi không còn `open`
 */
export const reports = pgTable(
  "reports",
  {
    id: id(),
    reporterId: uuid("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetKind: reportTargetEnum("target_kind").notNull(),
    targetId: uuid("target_id").notNull(),
    spaceId: uuid("space_id").references(() => spaces.id, { onDelete: "cascade" }),
    reason: reportReasonEnum("reason").notNull(),
    note: text("note"),
    state: reportStateEnum("state").notNull().default("open"),
    resolvedBy: uuid("resolved_by").references(() => users.id, { onDelete: "set null" }),
    resolvedAt: tstz("resolved_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("reports_once_key").on(t.reporterId, t.targetKind, t.targetId),
    index("reports_target_idx").on(t.targetKind, t.targetId),
    index("reports_space_open_idx").on(t.spaceId, t.createdAt).where(sql`${t.state} = 'open'`),
    check("reports_note_len", sql`${t.note} IS NULL OR char_length(${t.note}) <= 1000`),
    check("reports_resolved", sql`(${t.state} = 'open') = (${t.resolvedAt} IS NULL)`),
  ],
);

/**
 * Bảng `space_bans`: user bị cấm khỏi một xóm (SpaceBan); không vào lại bằng lời mời cho tới khi được gỡ cấm (khoá chính `(space_id, user_id)`). Ghi bởi api.
 */
export const spaceBans = pgTable(
  "space_bans",
  {
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    bannedBy: uuid("banned_by").references(() => users.id, { onDelete: "set null" }),
    reason: text("reason"),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.spaceId, t.userId] }),
    check("space_bans_reason_len", sql`${t.reason} IS NULL OR char_length(${t.reason}) <= 500`),
  ],
);

/**
 * Bảng `push_subscriptions`: một đăng ký Web Push (VAPID) của một trình duyệt. Api ghi, worker đọc để gửi push.
 * `endpoint` duy nhất; `p256dh`, `auth`: khoá mã hoá của trình duyệt.
 */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    createdAt: createdAt(),
    lastUsedAt: tstz("last_used_at"),
  },
  (t) => [
    uniqueIndex("push_subscriptions_endpoint_key").on(t.endpoint),
    index("push_subscriptions_user_idx").on(t.userId),
  ],
);

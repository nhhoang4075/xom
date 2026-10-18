import { sql } from "drizzle-orm";
import { check, index, pgTable, primaryKey, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, tstz } from "./_common.ts";
import { reportReasonEnum, reportStateEnum, reportTargetEnum } from "./enums.ts";
import { users } from "./identity.ts";
import { spaces } from "./space.ts";

/**
 * A report against any reportable thing. target_id is polymorphic (no FK) because targets live in
 * different tables and may be soft-deleted; space_id is set when the target belongs to a space so
 * Owner/Admin of that space can review it. Written by api.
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

/** A user banned from a space: cannot join or be invited until unbanned. Written by api. */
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

/** One Web Push (VAPID) subscription per browser. Written by api; read by worker to send pushes. */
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

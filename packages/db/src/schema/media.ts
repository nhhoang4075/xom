import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { id, timestamps, tstz } from "./_common.ts";
import { spaceItems } from "./economy.ts";
import { recordingEndReasonEnum, recordingStatusEnum } from "./enums.ts";
import { users } from "./identity.ts";
import { spaces, zones } from "./space.ts";

export const recordings = pgTable(
  "recordings",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    zoneId: uuid("zone_id").notNull(),
    spaceItemId: uuid("space_item_id").notNull(),
    startedBy: uuid("started_by").references(() => users.id, { onDelete: "set null" }),
    status: recordingStatusEnum("status").notNull().default("pending"),
    egressId: text("egress_id"),
    objectKey: text("object_key").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    durationMs: integer("duration_ms"),
    startedAt: tstz("started_at"),
    endedAt: tstz("ended_at"),
    endReason: recordingEndReasonEnum("end_reason"),
    deletedAt: tstz("deleted_at"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("recordings_object_key").on(t.objectKey),
    uniqueIndex("recordings_egress_id").on(t.egressId).where(sql`${t.egressId} IS NOT NULL`),
    uniqueIndex("recordings_one_live_per_item")
      .on(t.spaceItemId)
      .where(sql`${t.status} IN ('pending', 'recording')`),
    index("recordings_space_listed_idx")
      .on(t.spaceId, t.endedAt.desc())
      .where(sql`${t.status} IN ('processing', 'ready', 'failed') AND ${t.deletedAt} IS NULL`),
    index("recordings_ended_idx").on(t.endedAt).where(sql`${t.endedAt} IS NOT NULL`),
    foreignKey({
      name: "recordings_space_item_same_space_fk",
      columns: [t.spaceItemId, t.spaceId],
      foreignColumns: [spaceItems.id, spaceItems.spaceId],
    }).onDelete("cascade"),
    foreignKey({
      name: "recordings_zone_same_space_fk",
      columns: [t.zoneId, t.spaceId],
      foreignColumns: [zones.id, zones.spaceId],
    }).onDelete("cascade"),
    check("recordings_size_nonnegative", sql`${t.sizeBytes} IS NULL OR ${t.sizeBytes} >= 0`),
    check("recordings_duration_range", sql`${t.durationMs} IS NULL OR ${t.durationMs} BETWEEN 0 AND 7200000`),
    check(
      "recordings_started_when_running",
      sql`${t.status} IN ('pending', 'cancelled', 'failed') OR ${t.startedAt} IS NOT NULL`,
    ),
    check(
      "recordings_ready_complete",
      sql`${t.status} <> 'ready' OR (${t.endedAt} IS NOT NULL AND ${t.sizeBytes} IS NOT NULL AND ${t.durationMs} IS NOT NULL)`,
    ),
  ],
);

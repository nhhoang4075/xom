import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, tstz } from "./_common.ts";
import { users } from "./identity.ts";
import { radioDiscUnlocks } from "./radio-discs.ts";
import { spaces } from "./space.ts";

export const radioTracks = pgTable(
  "radio_tracks",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    discId: uuid("disc_id"),
    objectKey: text("object_key"),
    mimeType: text("mime_type").$type<"audio/mpeg" | "audio/mp4">(),
    sizeBytes: integer("size_bytes"),
    durationMs: integer("duration_ms"),
    position: integer("position"),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    deletedAt: tstz("deleted_at"),
  },
  (t) => [
    foreignKey({
      name: "radio_tracks_owned_disc",
      columns: [t.spaceId, t.discId],
      foreignColumns: [radioDiscUnlocks.spaceId, radioDiscUnlocks.discId],
    }).onDelete("cascade"),
    uniqueIndex("radio_tracks_active_disc")
      .on(t.spaceId, t.discId)
      .where(sql`${t.discId} IS NOT NULL AND ${t.deletedAt} IS NULL`),
    check(
      "radio_tracks_source",
      sql`(${t.discId} IS NULL AND ${t.objectKey} IS NOT NULL AND ${t.mimeType} IS NOT NULL AND ${t.sizeBytes} IS NOT NULL) OR (${t.discId} IS NOT NULL AND ${t.objectKey} IS NULL AND ${t.mimeType} IS NULL AND ${t.sizeBytes} IS NULL AND ${t.uploadedBy} IS NULL AND ${t.durationMs} IS NOT NULL)`,
    ),
    uniqueIndex("radio_tracks_object_key").on(t.objectKey),
    index("radio_tracks_pending_idx")
      .on(t.spaceId, t.createdAt)
      .where(sql`${t.durationMs} IS NULL AND ${t.deletedAt} IS NULL`),
    index("radio_tracks_deleted_idx").on(t.deletedAt).where(sql`${t.deletedAt} IS NOT NULL`),
    check("radio_tracks_title_length", sql`char_length(btrim(${t.title})) BETWEEN 1 AND 80`),
    check("radio_tracks_mime", sql`${t.mimeType} IN ('audio/mpeg', 'audio/mp4')`),
    check("radio_tracks_size", sql`${t.sizeBytes} BETWEEN 1 AND 15728640`),
    check("radio_tracks_duration", sql`${t.durationMs} IS NULL OR ${t.durationMs} BETWEEN 10000 AND 900000`),
    check("radio_tracks_position", sql`${t.position} IS NULL OR ${t.position} >= 1`),
    check(
      "radio_tracks_playlist_member",
      sql`(${t.position} IS NOT NULL) = (${t.durationMs} IS NOT NULL AND ${t.deletedAt} IS NULL)`,
    ),
  ],
);

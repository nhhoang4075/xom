import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, tstz } from "./_common.ts";
import { users } from "./identity.ts";
import { spaces } from "./space.ts";

export const radioTracks = pgTable(
  "radio_tracks",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    objectKey: text("object_key").notNull(),
    mimeType: text("mime_type").$type<"audio/mpeg" | "audio/mp4">().notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    durationMs: integer("duration_ms"),
    position: integer("position"),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    deletedAt: tstz("deleted_at"),
  },
  (t) => [
    uniqueIndex("radio_tracks_object_key").on(t.objectKey),
    index("radio_tracks_playlist_idx")
      .on(t.spaceId, t.position)
      .where(sql`${t.durationMs} IS NOT NULL AND ${t.deletedAt} IS NULL`),
    index("radio_tracks_pending_idx")
      .on(t.spaceId, t.createdAt)
      .where(sql`${t.durationMs} IS NULL AND ${t.deletedAt} IS NULL`),
    index("radio_tracks_deleted_idx").on(t.deletedAt).where(sql`${t.deletedAt} IS NOT NULL`),
    check("radio_tracks_title_length", sql`char_length(btrim(${t.title})) BETWEEN 1 AND 80`),
    check("radio_tracks_mime", sql`${t.mimeType} IN ('audio/mpeg', 'audio/mp4')`),
    check("radio_tracks_size", sql`${t.sizeBytes} BETWEEN 1 AND 15728640`),
    check("radio_tracks_duration", sql`${t.durationMs} IS NULL OR ${t.durationMs} BETWEEN 10000 AND 900000`),
    check("radio_tracks_position", sql`${t.position} IS NULL OR ${t.position} BETWEEN 1 AND 20`),
    check("radio_tracks_ready", sql`(${t.durationMs} IS NULL) = (${t.position} IS NULL)`),
  ],
);

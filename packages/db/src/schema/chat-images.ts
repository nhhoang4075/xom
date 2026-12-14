import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, tstz } from "./_common.ts";
import { chatMessages } from "./collab.ts";

export const chatImages = pgTable(
  "chat_images",
  {
    id: id(),
    uploaderId: uuid("uploader_id").notNull(),
    channel: text("channel").$type<"zone" | "dm">().notNull(),
    spaceId: uuid("space_id"),
    zoneId: uuid("zone_id"),
    peerId: uuid("peer_id"),
    objectKey: text("object_key").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    verifiedAt: tstz("verified_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("chat_images_object_key").on(t.objectKey),
    index("chat_images_created_idx").on(t.createdAt),
    check(
      "chat_images_destination",
      sql`
    (${t.channel} = 'zone' AND ${t.spaceId} IS NOT NULL AND ${t.zoneId} IS NOT NULL AND ${t.peerId} IS NULL)
    OR (${t.channel} = 'dm' AND ${t.spaceId} IS NULL AND ${t.zoneId} IS NULL AND ${t.peerId} IS NOT NULL
      AND ${t.peerId} <> ${t.uploaderId})`,
    ),
    check(
      "chat_images_type",
      sql`${t.contentType} IN ('image/png', 'image/jpeg', 'image/webp', 'image/gif')`,
    ),
    check("chat_images_size", sql`${t.sizeBytes} BETWEEN 1 AND 26214400`),
  ],
);

export const chatMessageImages = pgTable(
  "chat_message_images",
  {
    chatMessageId: uuid("chat_message_id").notNull(),
    position: integer("position").notNull(),
    chatImageId: uuid("chat_image_id")
      .notNull()
      .references(() => chatImages.id, { onDelete: "cascade" }),
    recipientIds: uuid("recipient_ids").array().notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.chatMessageId, t.position] }),
    foreignKey({
      name: "chat_message_images_chat_message_id_chat_messages_id_fk",
      columns: [t.chatMessageId],
      foreignColumns: [chatMessages.id],
    }).onDelete("cascade"),
    uniqueIndex("chat_message_images_image_key").on(t.chatImageId),
    index("chat_message_images_sent_idx").on(t.sentAt),
    check("chat_message_images_audience", sql`cardinality(${t.recipientIds}) > 0`),
    check("chat_message_images_position", sql`${t.position} BETWEEN 0 AND 4`),
  ],
);

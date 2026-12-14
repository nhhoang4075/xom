import type { LibraryItem } from "@xom/protocol";
import { sql } from "drizzle-orm";
import {
  bigint,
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
import { bytea, createdAt, id, jsonb, timestamps, tstz, updatedAt } from "./_common.ts";
import { chatChannelEnum, collabDocKindEnum, fileSourceEnum } from "./enums.ts";
import { users } from "./identity.ts";
import { spaces, zones } from "./space.ts";

export const collabDocs = pgTable(
  "collab_docs",
  {
    name: text("name").primaryKey(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    kind: collabDocKindEnum("kind").notNull(),
    yjsState: bytea("yjs_state").notNull(),
    textPreview: text("text_preview"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("collab_docs_space_idx").on(t.spaceId, t.kind),
    check(
      "collab_docs_name_shape",
      sql`${t.name} ~ ('^space/' || ${t.spaceId}::text || '/' || ${t.kind}::text || '/[0-9a-f-]{36}$')`,
    ),
  ],
);

export const boardPages = pgTable(
  "board_pages",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("board_pages_space_idx").on(t.spaceId, t.createdAt),
    uniqueIndex("board_pages_id_space_key").on(t.id, t.spaceId),
    check("board_pages_name_len", sql`char_length(${t.name}) BETWEEN 1 AND 60`),
  ],
);

export const whiteboardLibraries = pgTable("whiteboard_libraries", {
  spaceId: uuid("space_id")
    .primaryKey()
    .references(() => spaces.id, { onDelete: "cascade" }),
  items: jsonb<LibraryItem[]>("items").notNull(),
  version: integer("version").notNull().default(0),
  updatedBy: uuid("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: updatedAt(),
});

export const collabRewardUpdates = pgTable(
  "collab_reward_updates",
  {
    id: id(),
    collabDocName: text("collab_doc_name")
      .notNull()
      .references(() => collabDocs.name, { onDelete: "cascade" }),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    zoneId: uuid("zone_id"),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    updatedAt: tstz("updated_at").notNull(),
    busEventId: uuid("bus_event_id").notNull(),
    publishedAt: tstz("published_at"),
  },
  (t) => [
    index("collab_reward_updates_window_idx").on(t.spaceId, t.zoneId, t.updatedAt, t.userId),
    index("collab_reward_updates_bus_event_idx").on(t.busEventId),
    index("collab_reward_updates_pending_idx").on(t.busEventId).where(sql`${t.publishedAt} IS NULL`),
    index("collab_reward_updates_published_idx").on(t.publishedAt).where(sql`${t.publishedAt} IS NOT NULL`),
    foreignKey({
      name: "collab_reward_updates_zone_same_space_fk",
      columns: [t.zoneId, t.spaceId],
      foreignColumns: [zones.id, zones.spaceId],
    }).onDelete("cascade"),
  ],
);

export const files = pgTable(
  "files",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    zoneId: uuid("zone_id"),
    folder: text("folder"),
    name: text("name").notNull(),
    objectKey: text("object_key").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    mime: text("mime").notNull(),
    sha256: text("sha256"),
    source: fileSourceEnum("source").notNull().default("upload"),
    pinned: boolean("pinned").notNull().default(false),
    uploadedBy: uuid("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    completedAt: tstz("completed_at"),
    deletedAt: tstz("deleted_at"),
    deletedBy: uuid("deleted_by").references(() => users.id, { onDelete: "set null" }),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("files_object_key").on(t.objectKey),
    index("files_space_zone_idx")
      .on(t.spaceId, t.zoneId, t.createdAt.desc().nullsFirst())
      .where(sql`${t.deletedAt} IS NULL`),
    index("files_uploader_idx").on(t.uploadedBy),
    index("files_deleted_idx").on(t.deletedAt).where(sql`${t.deletedAt} IS NOT NULL`),
    foreignKey({
      name: "files_zone_same_space_fk",
      columns: [t.zoneId, t.spaceId],
      foreignColumns: [zones.id, zones.spaceId],
    }).onDelete("cascade"),
    check("files_size_positive", sql`${t.sizeBytes} > 0`),
    check("files_name_len", sql`char_length(${t.name}) BETWEEN 1 AND 200`),
    check("files_sha256_hex", sql`${t.sha256} IS NULL OR ${t.sha256} ~ '^[0-9a-f]{64}$'`),
    check("files_chat_in_cabinet", sql`${t.source} <> 'chat' OR ${t.zoneId} IS NULL`),
    check("files_pin_on_shelf", sql`NOT ${t.pinned} OR ${t.zoneId} IS NOT NULL`),
  ],
);

export const fileOpens = pgTable(
  "file_opens",
  {
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    firstOpenedAt: tstz("first_opened_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.fileId, t.userId] })],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: id(),
    channel: chatChannelEnum("channel").notNull(),
    spaceId: uuid("space_id").references(() => spaces.id, { onDelete: "cascade" }),
    zoneId: uuid("zone_id"),
    dmUserLow: uuid("dm_user_low").references(() => users.id, { onDelete: "cascade" }),
    dmUserHigh: uuid("dm_user_high").references(() => users.id, { onDelete: "cascade" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    body: text("body").notNull().default(""),
    mentions: uuid("mentions").array().notNull().default(sql`'{}'::uuid[]`),
    mentionAll: boolean("mention_all").notNull().default(false),
    editedAt: tstz("edited_at"),
    deletedAt: tstz("deleted_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("chat_messages_space_idx")
      .on(t.spaceId, t.createdAt.desc().nullsFirst(), t.id.desc().nullsFirst())
      .where(sql`${t.channel} = 'space'`),
    index("chat_messages_zone_idx")
      .on(t.zoneId, t.createdAt.desc().nullsFirst(), t.id.desc().nullsFirst())
      .where(sql`${t.channel} = 'zone'`),
    index("chat_messages_dm_idx")
      .on(t.dmUserLow, t.dmUserHigh, t.createdAt.desc().nullsFirst(), t.id.desc().nullsFirst())
      .where(sql`${t.channel} = 'dm'`),
    index("chat_messages_author_idx").on(t.authorId),
    foreignKey({
      name: "chat_messages_zone_same_space_fk",
      columns: [t.zoneId, t.spaceId],
      foreignColumns: [zones.id, zones.spaceId],
    }).onDelete("cascade"),
    check(
      "chat_messages_channel_refs",
      sql`(${t.channel} = 'space' AND ${t.spaceId} IS NOT NULL AND ${t.zoneId} IS NULL AND ${t.dmUserLow} IS NULL AND ${t.dmUserHigh} IS NULL)
       OR (${t.channel} = 'zone' AND ${t.spaceId} IS NOT NULL AND ${t.zoneId} IS NOT NULL AND ${t.dmUserLow} IS NULL AND ${t.dmUserHigh} IS NULL)
       OR (${t.channel} = 'dm' AND ${t.spaceId} IS NULL AND ${t.zoneId} IS NULL AND ${t.dmUserLow} < ${t.dmUserHigh}
           AND ${t.authorId} IN (${t.dmUserLow}, ${t.dmUserHigh}))`,
    ),
    check("chat_messages_body", sql`char_length(${t.body}) <= 2000`),
  ],
);

export const chatMessageFiles = pgTable(
  "chat_message_files",
  {
    chatMessageId: uuid("chat_message_id")
      .notNull()
      .references(() => chatMessages.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    fileId: uuid("file_id")
      .notNull()
      .references(() => files.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.chatMessageId, t.position] }),
    index("chat_message_files_file_idx").on(t.fileId),
    check("chat_message_files_position", sql`${t.position} BETWEEN 0 AND 4`),
  ],
);

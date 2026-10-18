import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { bytea, createdAt, id, timestamps, tstz, updatedAt } from "./_common.ts";
import { chatChannelEnum, collabDocKindEnum, fileSourceEnum } from "./enums.ts";
import { users } from "./identity.ts";
import { spaces, zones } from "./space.ts";

/**
 * Bảng `collab_docs`: ảnh chụp trạng thái Yjs của một CollabDoc (bảng trắng hoặc ghi chú). Chỉ apps/collab ghi (Hocuspocus `onStoreDocument`).
 * - `name`: khoá chính, dạng `space/{spaceId}/{kind}/{collabDocId}`; với Board thì `collabDocId` là id SpaceItem `whiteboard`
 * - `yjs_state`: trạng thái nhị phân Yjs
 * - `text_preview`: văn bản thuần suy ra để tìm kiếm/recap, dựng lại được từ `yjs_state`
 */
export const collabDocs = pgTable(
  "collab_docs",
  {
    name: text("name").primaryKey(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    kind: collabDocKindEnum("kind").notNull(),
    yjsState: bytea("yjs_state").notNull(),
    // derived plain text for search/recap; rebuildable from yjs_state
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

/**
 * Bảng `files`: một tệp người dùng tải lên (File), lưu ở R2. Ghi bởi api.
 * - `zone_id` null = ở tủ tài liệu (Cabinet) chung của xóm; có giá trị = ở kệ (Shelf) của zone đó
 * - dòng tạo lúc cấp presign (`completed_at` null = đang chờ tải lên), hoàn tất sau khi kiểm kích thước
 * - `object_key` (khoá R2, duy nhất), `size_bytes` > 0, `mime`, `sha256` (hex 64 ký tự, tuỳ chọn)
 * - `source`: `upload` hoặc `chat` (tệp từ chat luôn ở tủ, không ghim được); `pinned` chỉ dùng trên kệ
 * - `deleted_at`, `deleted_by`: xoá mềm
 */
export const files = pgTable(
  "files",
  {
    id: id(),
    spaceId: uuid("space_id")
      .notNull()
      .references(() => spaces.id, { onDelete: "cascade" }),
    zoneId: uuid("zone_id"),
    // free-text folder inside the cabinet; chat uploads use source='chat' (UI: "Từ chat")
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

/**
 * Bảng `file_opens`: lần đầu một user mở một file (khoá chính `(file_id, user_id)`), để đếm "được mở bởi N người khác" không trùng. Ghi bởi api.
 */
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

/**
 * Bảng `chat_messages`: một ChatMessage (tin nhắn) trong một kênh. Ghi bởi world.
 * `channel` quyết định cột tham chiếu nào được điền:
 * - `space`: `space_id`
 * - `zone`: `space_id` + `zone_id`
 * - `dm`: `dm_user_low < dm_user_high` (không có `space_id`), tác giả là một trong hai người
 * `body` tối đa 2000 ký tự, được rỗng nếu có `file_id`; `edited_at`, `deleted_at` (xoá mềm).
 */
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
    fileId: uuid("file_id").references(() => files.id, { onDelete: "set null" }),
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
    check(
      "chat_messages_body",
      sql`char_length(${t.body}) <= 2000 AND (char_length(${t.body}) > 0 OR ${t.fileId} IS NOT NULL)`,
    ),
  ],
);

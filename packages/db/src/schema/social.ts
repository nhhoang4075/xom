import { sql } from "drizzle-orm";
import { check, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, jsonb, timestamps, tstz } from "./_common.ts";
import { meetups } from "./calendar.ts";
import { files } from "./collab.ts";
import { commentTargetEnum, followTargetEnum, postAudienceEnum, postKindEnum } from "./enums.ts";
import { users } from "./identity.ts";
import { spaces } from "./space.ts";

/**
 * Bảng `follows`: một Follow (theo dõi) một user hoặc một xóm. Ghi bởi api.
 * `target_kind` quyết định cột đích nào được điền (`target_user_id` hoặc `target_space_id`); không tự theo dõi mình; mỗi người theo dõi một đích một lần.
 */
export const follows = pgTable(
  "follows",
  {
    id: id(),
    followerId: uuid("follower_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetKind: followTargetEnum("target_kind").notNull(),
    targetUserId: uuid("target_user_id").references(() => users.id, { onDelete: "cascade" }),
    targetSpaceId: uuid("target_space_id").references(() => spaces.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("follows_user_key").on(t.followerId, t.targetUserId),
    uniqueIndex("follows_space_key").on(t.followerId, t.targetSpaceId),
    index("follows_target_user_idx").on(t.targetUserId).where(sql`${t.targetUserId} IS NOT NULL`),
    index("follows_target_space_idx").on(t.targetSpaceId).where(sql`${t.targetSpaceId} IS NOT NULL`),
    check(
      "follows_target_shape",
      sql`(${t.targetKind} = 'user' AND ${t.targetUserId} IS NOT NULL AND ${t.targetSpaceId} IS NULL AND ${t.targetUserId} <> ${t.followerId})
       OR (${t.targetKind} = 'space' AND ${t.targetSpaceId} IS NOT NULL AND ${t.targetUserId} IS NULL)`,
    ),
  ],
);

/**
 * Danh sách ảnh đính kèm bài đăng (`posts.media`): mỗi phần tử có `photoKey` và kích thước `w`, `h` (pixel) tuỳ chọn.
 */
export type PostMedia = { photoKey: string; w?: number; h?: number }[];

/**
 * Bảng `posts`: một Post (bài đăng) đã đăng. Ghi bởi api. Bản nháp recap không lưu: api dựng khi cần và chỉ INSERT lúc người dùng đăng.
 * - `space_id`: bài trong xóm (người xem `members`/`public`) hoặc null cho bài cá nhân (`followers`/`friends`/`public`); có CHECK
 * - `audience`: không có mặc định ở DB, api chọn (`members` trong xóm, `followers` ngoài xóm). Xóm `private` không được có bài `public`: services kiểm (cần `spaces.visibility`), và khi đọc, bài `public` của xóm về sau chuyển `private` được đối xử như `members`
 * - `kind`: `text` hoặc `recap`; recap cần `recap_ref_kind` (gathering / meetup / focus_session) và `recap_ref_id`, và mỗi nguồn chỉ một recap còn sống
 * - `body` <= 5000 ký tự; `media`: mảng ảnh; `deleted_at`: xoá mềm
 */
export const posts = pgTable(
  "posts",
  {
    id: id(),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    // hard-deleting a space removes its posts (a 'members' post has no meaning without the space)
    spaceId: uuid("space_id").references(() => spaces.id, { onDelete: "cascade" }),
    kind: postKindEnum("kind").notNull().default("text"),
    audience: postAudienceEnum("audience").notNull(),
    body: text("body").notNull(),
    media: jsonb<PostMedia>("media").notNull().default(sql`'[]'::jsonb`),
    recapRefKind: text("recap_ref_kind"),
    recapRefId: uuid("recap_ref_id"),
    deletedAt: tstz("deleted_at"),
    ...timestamps(),
  },
  (t) => [
    index("posts_author_time_idx")
      .on(t.authorId, t.createdAt.desc().nullsFirst(), t.id.desc().nullsFirst())
      .where(sql`${t.deletedAt} IS NULL`),
    index("posts_space_time_idx")
      .on(t.spaceId, t.createdAt.desc().nullsFirst(), t.id.desc().nullsFirst())
      .where(sql`${t.deletedAt} IS NULL AND ${t.spaceId} IS NOT NULL`),
    // one live recap per source: whoever posts first, the others see that post
    uniqueIndex("posts_recap_source_uniq")
      .on(t.recapRefKind, t.recapRefId)
      .where(sql`${t.kind} = 'recap' AND ${t.deletedAt} IS NULL`),
    check("posts_body_len", sql`char_length(${t.body}) <= 5000`),
    check(
      "posts_recap_shape",
      sql`(${t.kind} = 'recap' AND ${t.recapRefKind} IN ('gathering', 'meetup', 'focus_session') AND ${t.recapRefId} IS NOT NULL)
       OR (${t.kind} = 'text' AND ${t.recapRefKind} IS NULL AND ${t.recapRefId} IS NULL)`,
    ),
    check("posts_media_array", sql`jsonb_typeof(${t.media}) = 'array'`),
    check(
      "posts_audience_shape",
      sql`(${t.spaceId} IS NOT NULL AND ${t.audience} IN ('members', 'public'))
       OR (${t.spaceId} IS NULL AND ${t.audience} IN ('followers', 'friends', 'public'))`,
    ),
  ],
);

/**
 * Bảng `comments`: một Comment (bình luận) dưới bài đăng, sự kiện hoặc file. Ghi bởi api.
 * `target_kind` quyết định đúng một trong ba cột `post_id`, `meetup_id`, `file_id` được điền; `body` 1-2000 ký tự; `deleted_at`: xoá mềm.
 */
export const comments = pgTable(
  "comments",
  {
    id: id(),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetKind: commentTargetEnum("target_kind").notNull(),
    postId: uuid("post_id").references(() => posts.id, { onDelete: "cascade" }),
    meetupId: uuid("meetup_id").references(() => meetups.id, { onDelete: "cascade" }),
    fileId: uuid("file_id").references(() => files.id, { onDelete: "cascade" }),
    body: text("body").notNull(),
    deletedAt: tstz("deleted_at"),
    ...timestamps(),
  },
  (t) => [
    index("comments_post_idx").on(t.postId, t.createdAt).where(sql`${t.postId} IS NOT NULL`),
    index("comments_meetup_idx").on(t.meetupId, t.createdAt).where(sql`${t.meetupId} IS NOT NULL`),
    index("comments_file_idx").on(t.fileId, t.createdAt).where(sql`${t.fileId} IS NOT NULL`),
    index("comments_author_idx").on(t.authorId),
    check(
      "comments_target_shape",
      sql`num_nonnulls(${t.postId}, ${t.meetupId}, ${t.fileId}) = 1 AND (
            (${t.targetKind} = 'post' AND ${t.postId} IS NOT NULL)
         OR (${t.targetKind} = 'meetup' AND ${t.meetupId} IS NOT NULL)
         OR (${t.targetKind} = 'file' AND ${t.fileId} IS NOT NULL))`,
    ),
    check("comments_body_len", sql`char_length(${t.body}) BETWEEN 1 AND 2000`),
  ],
);

/**
 * Bảng `reactions`: một Reaction (cảm xúc) của user lên đúng một bài đăng hoặc một bình luận. Ghi bởi api.
 * `emoji` 1-16 ký tự; mỗi người một emoji một lần trên mỗi đích.
 */
export const reactions = pgTable(
  "reactions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    postId: uuid("post_id").references(() => posts.id, { onDelete: "cascade" }),
    commentId: uuid("comment_id").references(() => comments.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("reactions_post_key").on(t.postId, t.userId, t.emoji),
    uniqueIndex("reactions_comment_key").on(t.commentId, t.userId, t.emoji),
    check("reactions_one_target", sql`num_nonnulls(${t.postId}, ${t.commentId}) = 1`),
    check("reactions_emoji_len", sql`char_length(${t.emoji}) BETWEEN 1 AND 16`),
  ],
);

/**
 * Bảng `notifications`: một Notification (thông báo) cho một user. Worker tạo; api chỉ ghi `read_at` (đánh dấu đã đọc, spec/03 §5).
 * - `kind`: khoá snake_case; `payload`: nội dung, protocol kiểm hợp lệ
 * - `dedupe_key`: duy nhất, lấy từ BusEvent sinh ra thông báo vì worker xử lý at-least-once (có thể nhận trùng)
 * - `read_at` null = chưa đọc
 */
export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    spaceId: uuid("space_id").references(() => spaces.id, { onDelete: "cascade" }),
    payload: jsonb<Record<string, unknown>>("payload").notNull().default(sql`'{}'::jsonb`),
    // dedupe key from the BusEvent that produced it (worker is at-least-once)
    dedupeKey: text("dedupe_key"),
    readAt: tstz("read_at"),
    ...timestamps(),
  },
  (t) => [
    index("notifications_user_time_idx").on(
      t.userId,
      t.createdAt.desc().nullsFirst(),
      t.id.desc().nullsFirst(),
    ),
    index("notifications_unread_idx").on(t.userId).where(sql`${t.readAt} IS NULL`),
    uniqueIndex("notifications_dedupe_key").on(t.dedupeKey),
    check("notifications_kind_format", sql`${t.kind} ~ '^[a-z0-9_.]+$'`),
  ],
);

import { sql } from "drizzle-orm";
import { check, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { createdAt, id, jsonb, timestamps, tstz } from "./_common.ts";
import { meetups } from "./calendar.ts";
import { files } from "./collab.ts";
import { commentTargetEnum, followTargetEnum, postAudienceEnum, postKindEnum } from "./enums.ts";
import { users } from "./identity.ts";
import { spaces } from "./space.ts";

/** Follow a user or a space; target_kind decides which target column is set. */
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

export type PostMedia = { photoKey: string; w?: number; h?: number }[];

/**
 * A published post. Recap drafts are not stored: api builds the draft on request and inserts
 * only when the user publishes. recap_ref_kind (đề xuất): 'gathering' | 'meetup' | 'focus_session'.
 * audience: space posts 'members' | 'public'; personal posts 'followers' | 'friends' | 'public'.
 * No DB default: api picks it ('members' in a space, 'followers' otherwise). A private space
 * cannot hold 'public' posts: checked in services (needs spaces.visibility), and readers treat
 * 'public' in a space that later turned private as 'members'.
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

/** Comment under a post, meetup or file (target_kind decides which column is set). */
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

/** Reaction on a post or a comment (exactly one target). */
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

/** Notification for one user. kind is a snake_case key; payload validated by protocol schema. */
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

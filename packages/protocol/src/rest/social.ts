import { z } from "zod";
import {
  COMMENT_TARGETS,
  NOTIFICATION_KINDS,
  POST_AUDIENCES,
  POST_KINDS,
  REACTION_TARGETS,
  RECAP_SOURCE_KINDS,
  REPORT_REASONS,
  REPORT_STATES,
  REPORT_TARGETS,
  SEARCH_KINDS,
} from "#src/enums.ts";
import {
  CursorQuery,
  DisplayName,
  Id,
  IsoDateTime,
  PhotoKey,
  page,
  ReactionEmoji,
  Slug,
  UserSummary,
} from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { FILE_CONTENT_TYPES } from "./activity.ts";
import { defineEndpoint } from "./define.ts";

export const RecapSource = named(
  "RecapSource",
  z.object({ kind: z.enum(RECAP_SOURCE_KINDS), id: Id }),
  "The session a recap is about. For a meetup, `id` is the id of one occurrence: the meetupId with its last 8 digits replaced by the date of the occurrence, YYYYMMDD.",
);
export type RecapSource = z.output<typeof RecapSource>;

const ReactionCount = z.object({ emoji: ReactionEmoji, count: z.int().nonnegative(), mine: z.boolean() });

export const REACTION_DISPLAY_NAME_LIMIT = 2;

export const ReactionSummary = named(
  "ReactionSummary",
  z.object({
    displayNames: z.array(DisplayName).max(REACTION_DISPLAY_NAME_LIMIT),
    total: z.int().nonnegative(),
  }),
);
export type ReactionSummary = z.output<typeof ReactionSummary>;

export const Post = named(
  "Post",
  z.object({
    postId: Id,
    kind: z.enum(POST_KINDS),
    author: UserSummary,
    spaceId: Id.nullable(),
    audience: z.enum(POST_AUDIENCES),
    text: z.string().max(5000),
    photoKeys: z.array(PhotoKey).max(4),
    recapSource: RecapSource.nullable(),
    participants: z.array(UserSummary),
    commentCount: z.int().nonnegative(),
    reactions: z.array(ReactionCount),
    reactionSummary: ReactionSummary,
    createdAt: IsoDateTime,
    updatedAt: IsoDateTime,
  }),
);
export type Post = z.output<typeof Post>;
export const CreatePostRequest = named(
  "CreatePostRequest",
  z.object({
    text: z.string().trim().min(1).max(5000),
    spaceId: Id.optional(),
    audience: z.enum(POST_AUDIENCES).optional(),
    photoKeys: z.array(PhotoKey).max(4).default([]),
    recapSource: RecapSource.optional(),
  }),
);
export type CreatePostRequest = z.input<typeof CreatePostRequest>;
export const RecapDraft = named(
  "RecapDraft",
  z.object({
    source: RecapSource,
    spaceId: Id,
    title: z.string().max(120),
    startedAt: IsoDateTime,
    endedAt: IsoDateTime,
    participants: z.array(UserSummary),
    zoneName: z.string().nullable(),
    noteId: Id.nullable(),
    boardPageIds: z.array(Id).max(4),
    files: z
      .array(
        z.object({
          fileId: Id,
          name: z.string().min(1).max(200),
          contentType: z.enum(FILE_CONTENT_TYPES),
        }),
      )
      .max(10),
    suggestedText: z.string().max(5000),
    photoKeys: z.array(PhotoKey).max(4),
    postedPostId: Id.nullable(),
  }),
);
export type RecapDraft = z.output<typeof RecapDraft>;
export const UpdatePostRequest = named(
  "UpdatePostRequest",
  z
    .object({
      text: z.string().trim().min(1).max(5000),
      photoKeys: z.array(PhotoKey).max(4),
      audience: z.enum(POST_AUDIENCES),
    })
    .partial(),
);
export type UpdatePostRequest = z.input<typeof UpdatePostRequest>;

export const Comment = named(
  "Comment",
  z.object({
    commentId: Id,
    targetKind: z.enum(COMMENT_TARGETS),
    targetId: Id,
    author: UserSummary,
    text: z.string().max(2000),
    reactions: z.array(ReactionCount),
    reactionSummary: ReactionSummary,
    createdAt: IsoDateTime,
    editedAt: IsoDateTime.nullable(),
  }),
);
export type Comment = z.output<typeof Comment>;
export const CreateCommentRequest = named(
  "CreateCommentRequest",
  z.object({ targetKind: z.enum(COMMENT_TARGETS), targetId: Id, text: z.string().trim().min(1).max(2000) }),
);
export type CreateCommentRequest = z.input<typeof CreateCommentRequest>;
export const ReactionRequest = named(
  "ReactionRequest",
  z.object({ targetKind: z.enum(REACTION_TARGETS), targetId: Id, emoji: ReactionEmoji }),
);
export type ReactionRequest = z.input<typeof ReactionRequest>;

export const Notification = named(
  "Notification",
  z.object({
    notificationId: Id,
    kind: z.enum(NOTIFICATION_KINDS),
    actor: UserSummary.nullable(),
    spaceId: Id.nullable(),
    data: z.record(z.string(), z.unknown()),
    readAt: IsoDateTime.nullable(),
    createdAt: IsoDateTime,
  }),
);
export type Notification = z.output<typeof Notification>;
export const WebPushPayload = named(
  "WebPushPayload",
  z.object({
    pushDeliveryId: z.string().min(1),
    kind: z.enum(NOTIFICATION_KINDS),
    title: z.string(),
    body: z.string(),
    url: z.string(),
    data: z.record(z.string(), z.unknown()),
  }),
);
export type WebPushPayload = z.output<typeof WebPushPayload>;
export const MarkNotificationsReadRequest = named(
  "MarkNotificationsReadRequest",
  z.union([z.object({ notificationIds: z.array(Id).min(1).max(100) }), z.object({ all: z.literal(true) })]),
);
export type MarkNotificationsReadRequest = z.input<typeof MarkNotificationsReadRequest>;
export const PushSubscriptionRequest = named(
  "PushSubscriptionRequest",
  z.object({ endpoint: z.url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) }),
  "The browser's Web Push (VAPID) subscription.",
);
export type PushSubscriptionRequest = z.input<typeof PushSubscriptionRequest>;

export const SearchResult = named(
  "SearchResult",
  z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("user"), user: UserSummary }),
    z.object({
      kind: z.literal("space"),
      spaceId: Id,
      name: z.string(),
      slug: Slug.nullable(),
      memberCount: z.int().nonnegative(),
    }),
    z.object({ kind: z.literal("post"), postId: Id, excerpt: z.string(), author: UserSummary }),
  ]),
);
export type SearchResult = z.output<typeof SearchResult>;

export const Report = named(
  "Report",
  z.object({
    reportId: Id,
    targetKind: z.enum(REPORT_TARGETS),
    targetId: Id,
    spaceId: Id.nullable(),
    reason: z.enum(REPORT_REASONS),
    note: z.string().max(1000).nullable(),
    reporter: UserSummary,
    state: z.enum(REPORT_STATES),
    createdAt: IsoDateTime,
    resolvedAt: IsoDateTime.nullable(),
  }),
);
export type Report = z.output<typeof Report>;
export const CreateReportRequest = named(
  "CreateReportRequest",
  z.object({
    targetKind: z.enum(REPORT_TARGETS),
    targetId: Id,
    reason: z.enum(REPORT_REASONS),
    note: z.string().max(1000).optional(),
  }),
);
export type CreateReportRequest = z.input<typeof CreateReportRequest>;
export const ResolveReportRequest = named(
  "ResolveReportRequest",
  z.object({
    state: z.enum(["resolved", "dismissed"]),
    removeTarget: z.boolean().default(false),
    note: z.string().max(1000).optional(),
  }),
);
export type ResolveReportRequest = z.input<typeof ResolveReportRequest>;

const P = { postId: z.object({ postId: Id }) };
const tag = "social";
const tagMod = "moderation";
export const socialEndpoints = [
  defineEndpoint({
    operationId: "getFeed",
    method: "GET",
    path: "/feed",
    tag,
    summary: "Feed: posts from followed users/spaces, newest first",
    auth: "user",
    permission: "signed in",
    query: CursorQuery,
    response: page(Post),
  }),
  defineEndpoint({
    operationId: "createPost",
    method: "POST",
    path: "/posts",
    tag,
    summary: "Create a post (with recapSource it is posted as a recap)",
    auth: "user",
    permission: "signed in; with spaceId, must be a member",
    body: CreatePostRequest,
    response: Post,
    status: 201,
    rateLimit: [{ limit: 10, window: "hour", scope: "user" }],
    notes:
      "A recap is posted in the space of its source by someone who attended it. A source that already has a recap post gives 409 conflict with `postId` in details. `participants` names the other people who were present and allow `privacy.appearInRecaps`; it is empty for a text post.",
  }),
  defineEndpoint({
    operationId: "getPost",
    method: "GET",
    path: "/posts/:postId",
    tag,
    summary: "View a post",
    auth: "optional",
    permission: "follows the permission to view the post's space",
    params: P.postId,
    response: Post,
  }),
  defineEndpoint({
    operationId: "updatePost",
    method: "PATCH",
    path: "/posts/:postId",
    tag,
    summary: "Edit a post",
    auth: "user",
    permission: "the author",
    params: P.postId,
    body: UpdatePostRequest,
    response: Post,
  }),
  defineEndpoint({
    operationId: "deletePost",
    method: "DELETE",
    path: "/posts/:postId",
    tag,
    summary: "Delete a post",
    auth: "user",
    permission: "the author, or owner/admin of the space",
    params: P.postId,
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "listUserPosts",
    method: "GET",
    path: "/users/:userId/posts",
    tag,
    summary: "A user's posts, and the recaps that name them",
    auth: "optional",
    permission: "anyone can view (posts in private spaces are filtered out)",
    params: z.object({ userId: Id }),
    query: CursorQuery,
    response: page(Post),
  }),
  defineEndpoint({
    operationId: "listSpacePosts",
    method: "GET",
    path: "/spaces/:spaceId/posts",
    tag,
    summary: "Posts in a space",
    auth: "optional",
    permission: "follows the space's visibility",
    params: z.object({ spaceId: Id }),
    query: CursorQuery,
    response: page(Post),
  }),
  defineEndpoint({
    operationId: "listMyRecapDrafts",
    method: "GET",
    path: "/me/recaps",
    tag,
    summary:
      "Recap drafts waiting for me to post (sources I attended, not yet posted by anyone, within the last 7 days)",
    auth: "user",
    permission: "self",
    query: CursorQuery,
    response: page(RecapDraft),
  }),
  defineEndpoint({
    operationId: "getRecapDraft",
    method: "GET",
    path: "/recap-drafts/:sourceKind/:sourceId",
    tag,
    summary: "Build the recap draft of one source",
    auth: "user",
    permission: "someone who attended that source",
    params: z.object({ sourceKind: z.enum(RECAP_SOURCE_KINDS), sourceId: Id }),
    response: RecapDraft,
    notes:
      "Not stored: built from the session on every call. `boardPageIds` are the whiteboard pages drawn on during the session and not changed since, so the client can add their picture. Someone who was not present gets 404.",
  }),
  defineEndpoint({
    operationId: "listComments",
    method: "GET",
    path: "/comments",
    tag,
    summary: "Comments on a post, meetup or file (oldest first)",
    auth: "optional",
    permission: "follows the permission to view the target",
    query: z.object({ targetKind: z.enum(COMMENT_TARGETS), targetId: Id, ...CursorQuery.shape }),
    response: page(Comment),
  }),
  defineEndpoint({
    operationId: "createComment",
    method: "POST",
    path: "/comments",
    tag,
    summary: "Comment",
    auth: "user",
    permission: "can view the target (meetup/file: member)",
    body: CreateCommentRequest,
    response: Comment,
    status: 201,
    rateLimit: [{ limit: 30, window: "hour", scope: "user" }],
  }),
  defineEndpoint({
    operationId: "deleteComment",
    method: "DELETE",
    path: "/comments/:commentId",
    tag,
    summary: "Delete a comment",
    auth: "user",
    permission: "the author, the target's owner, or owner/admin",
    params: z.object({ commentId: Id }),
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "addReaction",
    method: "PUT",
    path: "/reactions",
    tag,
    summary: "Add a reaction (idempotent)",
    auth: "user",
    permission: "can view the target",
    body: ReactionRequest,
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "removeReaction",
    method: "DELETE",
    path: "/reactions",
    tag,
    summary: "Remove a reaction",
    auth: "user",
    permission: "self",
    query: ReactionRequest,
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "listNotifications",
    method: "GET",
    path: "/notifications",
    tag,
    summary: "My notifications, newest first",
    auth: "user",
    permission: "self",
    query: z.object({ unreadOnly: z.stringbool().default(false), ...CursorQuery.shape }),
    response: page(Notification),
  }),
  defineEndpoint({
    operationId: "countUnreadNotifications",
    method: "GET",
    path: "/notifications/unread-count",
    tag,
    summary: "Number of unread notifications",
    auth: "user",
    permission: "self",
    response: z.object({ unreadCount: z.int().nonnegative() }),
  }),
  defineEndpoint({
    operationId: "markNotificationsRead",
    method: "POST",
    path: "/notifications/read",
    tag,
    summary: "Mark as read",
    auth: "user",
    permission: "self",
    body: MarkNotificationsReadRequest,
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "createPushSubscription",
    method: "POST",
    path: "/push-subscriptions",
    tag,
    summary: "Register Web Push for this browser",
    auth: "user",
    permission: "self",
    body: PushSubscriptionRequest,
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "deletePushSubscription",
    method: "DELETE",
    path: "/push-subscriptions",
    tag,
    summary: "Cancel Web Push",
    auth: "user",
    permission: "self",
    query: z.object({ endpoint: z.url() }),
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "search",
    method: "GET",
    path: "/search",
    tag,
    summary: "Search users, public spaces, posts",
    auth: "optional",
    permission: "anyone can call; results are filtered by permission",
    query: z.object({
      q: z.string().trim().min(1).max(100),
      kind: z.enum(SEARCH_KINDS).optional(),
      ...CursorQuery.shape,
    }),
    response: page(SearchResult),
    rateLimit: [{ limit: 30, window: "minute", scope: "user" }],
  }),

  defineEndpoint({
    operationId: "createReport",
    method: "POST",
    path: "/reports",
    tag: tagMod,
    summary: "Report a file, post, comment, message, user, guestbook entry or space",
    auth: "user",
    permission: "can view the target",
    body: CreateReportRequest,
    response: Report,
    status: 201,
    rateLimit: [{ limit: 10, window: "hour", scope: "user" }],
  }),
  defineEndpoint({
    operationId: "listSpaceReports",
    method: "GET",
    path: "/spaces/:spaceId/reports",
    tag: tagMod,
    summary: "Reports in the space waiting to be handled",
    auth: "user",
    permission: "owner/admin (per 02-domain)",
    params: z.object({ spaceId: Id }),
    query: z.object({ state: z.enum(REPORT_STATES).optional(), ...CursorQuery.shape }),
    response: page(Report),
  }),
  defineEndpoint({
    operationId: "resolveReport",
    method: "PATCH",
    path: "/reports/:reportId",
    tag: tagMod,
    summary: "Handle a report (remove the content or dismiss)",
    auth: "user",
    permission: "owner/admin of the space that contains the target",
    params: z.object({ reportId: Id }),
    body: ResolveReportRequest,
    response: Report,
  }),
];

/** Bài đăng, bảng tin, tóm tắt, bình luận, cảm xúc, thông báo, tìm kiếm, báo cáo. */
import { z } from "zod";
import {
  COMMENT_TARGETS,
  NOTIFICATION_KINDS,
  POST_AUDIENCES,
  POST_KINDS,
  REACTION_TARGETS,
  REPORT_REASONS,
  REPORT_STATES,
  REPORT_TARGETS,
  SEARCH_KINDS,
} from "#src/enums.ts";
import {
  CursorQuery,
  Id,
  IsoDateTime,
  PhotoKey,
  page,
  ReactionEmoji,
  Slug,
  UserSummary,
} from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { defineEndpoint } from "./define.ts";

/**
 * Nguồn sinh ra một bài recap: tụ họp (`gathering`), sự kiện (`meetup`) hoặc phiên tập trung (`focus_session`).
 * Mỗi nguồn có tối đa một bài recap (ai đăng trước thì người khác thấy bài đó).
 */
export const RecapSource = named(
  "RecapSource",
  z.object({ kind: z.enum(["gathering", "meetup", "focus_session"]), id: Id }),
);
/** Kiểu của {@link RecapSource}. */
export type RecapSource = z.output<typeof RecapSource>;

const ReactionCount = z.object({ emoji: ReactionEmoji, count: z.int().nonnegative(), mine: z.boolean() });

/**
 * Một bài đăng trên bảng tin hoặc trong xóm, kèm tác giả, ảnh, số bình luận và cảm xúc.
 * Trả về từ `GET /feed`, `/posts/:postId`, danh sách bài của user và của xóm; `recapSource` khác null khi là bài recap.
 */
export const Post = named(
  "Post",
  z.object({
    postId: Id,
    kind: z.enum(POST_KINDS),
    author: UserSummary,
    spaceId: Id.nullable(),
    /** Ai xem được bài (luật ở 02-domain §5.1). */
    audience: z.enum(POST_AUDIENCES),
    text: z.string().max(5000),
    /** Khoá ảnh trong R2 (tối đa 4). */
    photoKeys: z.array(PhotoKey).max(4),
    /** Với recap: nguồn sinh ra (gatheringId, meetupId hoặc focusSessionId). */
    recapSource: RecapSource.nullable(),
    commentCount: z.int().nonnegative(),
    reactions: z.array(ReactionCount),
    createdAt: IsoDateTime,
    updatedAt: IsoDateTime,
  }),
);
/** Kiểu của {@link Post}. */
export type Post = z.output<typeof Post>;
/** Body của `POST /posts`: đăng bài mới, hoặc đăng recap nếu kèm `recapSource`. */
export const CreatePostRequest = named(
  "CreatePostRequest",
  z.object({
    text: z.string().trim().min(1).max(5000),
    spaceId: Id.optional(),
    /** Bỏ trống: `members` nếu có spaceId, `followers` nếu không. Sai cặp (spaceId, audience) thì 422. */
    audience: z.enum(POST_AUDIENCES).optional(),
    photoKeys: z.array(PhotoKey).max(4).default([]),
    /** Có thì đăng thành recap của nguồn đó: phải là người có mặt; nguồn đã có bài recap thì 409 `conflict` kèm `postId`. */
    recapSource: RecapSource.optional(),
  }),
);
/** Kiểu của {@link CreatePostRequest}. */
export type CreatePostRequest = z.input<typeof CreatePostRequest>;
/**
 * Bản nháp recap: không lưu, api dựng từ dữ liệu của nguồn mỗi lần mở. Chỉ người có mặt xem được.
 * Trả về từ `GET /me/recaps` và `GET /recap-drafts/:sourceKind/:sourceId`; client hiện bản nháp trong ô soạn; đăng bằng `POST /posts` kèm `recapSource`.
 */
export const RecapDraft = named(
  "RecapDraft",
  z.object({
    source: RecapSource,
    spaceId: Id,
    /** Tên zone nơi diễn ra (tụ họp, phiên tập trung) hoặc tên sự kiện. */
    title: z.string().max(120),
    startedAt: IsoDateTime,
    endedAt: IsoDateTime,
    /** Người có mặt, đã bỏ người tắt `appearInRecaps`. */
    participants: z.array(UserSummary),
    /** Chữ gợi ý; người dùng sửa trước khi đăng. */
    suggestedText: z.string().max(5000),
    /** Ảnh gợi ý (ảnh chụp bảng trắng lúc kết thúc…). */
    photoKeys: z.array(PhotoKey).max(4),
    /** Bài recap đã có người khác đăng cho nguồn này; khác null thì client hiện bài đó thay vì ô soạn. */
    postedPostId: Id.nullable(),
  }),
);
/** Kiểu của {@link RecapDraft}. */
export type RecapDraft = z.output<typeof RecapDraft>;
/** Body của `PATCH /posts/:postId`: sửa từng phần nội dung, ảnh, đối tượng xem của bài. */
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
/** Kiểu của {@link UpdatePostRequest}. */
export type UpdatePostRequest = z.input<typeof UpdatePostRequest>;

/**
 * Một bình luận dưới bài đăng hoặc đối tượng khác thuộc `COMMENT_TARGETS`.
 * Trả về từ `GET/POST /comments`; `editedAt` khác null nếu đã sửa.
 */
export const Comment = named(
  "Comment",
  z.object({
    commentId: Id,
    targetKind: z.enum(COMMENT_TARGETS),
    targetId: Id,
    author: UserSummary,
    text: z.string().max(2000),
    reactions: z.array(ReactionCount),
    createdAt: IsoDateTime,
    editedAt: IsoDateTime.nullable(),
  }),
);
/** Kiểu của {@link Comment}. */
export type Comment = z.output<typeof Comment>;
/** Body của `POST /comments`: đối tượng được bình luận (`targetKind` + `targetId`) và nội dung. */
export const CreateCommentRequest = named(
  "CreateCommentRequest",
  z.object({ targetKind: z.enum(COMMENT_TARGETS), targetId: Id, text: z.string().trim().min(1).max(2000) }),
);
/** Kiểu của {@link CreateCommentRequest}. */
export type CreateCommentRequest = z.input<typeof CreateCommentRequest>;
/** Body của `POST /reactions`: thêm cảm xúc (emoji) lên một đối tượng thuộc `REACTION_TARGETS`. */
export const ReactionRequest = named(
  "ReactionRequest",
  z.object({ targetKind: z.enum(REACTION_TARGETS), targetId: Id, emoji: ReactionEmoji }),
);
/** Kiểu của {@link ReactionRequest}. */
export type ReactionRequest = z.input<typeof ReactionRequest>;

/**
 * Một thông báo trong hộp thông báo của user.
 * `data` là dữ liệu tuỳ theo `kind`; `readAt` null nghĩa là chưa đọc.
 */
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
/** Kiểu của {@link Notification}. */
export type Notification = z.output<typeof Notification>;
/** Body của `POST /notifications/read`: danh sách `notificationIds` (1–100) hoặc `{ all: true }` cho tất cả. */
export const MarkNotificationsReadRequest = named(
  "MarkNotificationsReadRequest",
  z.union([z.object({ notificationIds: z.array(Id).min(1).max(100) }), z.object({ all: z.literal(true) })]),
);
/** Kiểu của {@link MarkNotificationsReadRequest}. */
export type MarkNotificationsReadRequest = z.input<typeof MarkNotificationsReadRequest>;
/** Body của `POST /push-subscriptions`: subscription Web Push (VAPID) của trình duyệt. */
export const PushSubscriptionRequest = named(
  "PushSubscriptionRequest",
  z.object({ endpoint: z.url(), keys: z.object({ p256dh: z.string(), auth: z.string() }) }),
  "Web Push (VAPID) subscription của trình duyệt.",
);
/** Kiểu của {@link PushSubscriptionRequest}. */
export type PushSubscriptionRequest = z.input<typeof PushSubscriptionRequest>;

/**
 * Một kết quả tìm kiếm, phân biệt theo `kind`: `user`, `space` hoặc `post`.
 * Trả về từ `GET /search`.
 */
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
/** Kiểu của {@link SearchResult}. */
export type SearchResult = z.output<typeof SearchResult>;

/**
 * Một báo cáo vi phạm (user, bài, bình luận…) trong hàng chờ kiểm duyệt.
 * Người dùng gửi qua `POST /reports`; owner/admin xem ở `GET /spaces/:spaceId/reports` và xử lý ở `PATCH /reports/:reportId`.
 */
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
/** Kiểu của {@link Report}. */
export type Report = z.output<typeof Report>;
/** Body của `POST /reports`: đối tượng, lý do và ghi chú tuỳ chọn. */
export const CreateReportRequest = named(
  "CreateReportRequest",
  z.object({
    targetKind: z.enum(REPORT_TARGETS),
    targetId: Id,
    reason: z.enum(REPORT_REASONS),
    note: z.string().max(1000).optional(),
  }),
);
/** Kiểu của {@link CreateReportRequest}. */
export type CreateReportRequest = z.input<typeof CreateReportRequest>;
/** Body của `PATCH /reports/:reportId`: `resolved` (đã xử lý) hoặc `dismissed` (bỏ qua), có thể kèm gỡ đối tượng bị báo cáo. */
export const ResolveReportRequest = named(
  "ResolveReportRequest",
  z.object({
    state: z.enum(["resolved", "dismissed"]),
    removeTarget: z.boolean().default(false),
    note: z.string().max(1000).optional(),
  }),
);
/** Kiểu của {@link ResolveReportRequest}. */
export type ResolveReportRequest = z.input<typeof ResolveReportRequest>;

const P = { postId: z.object({ postId: Id }) };
const tag = "social";
const tagMod = "moderation";
/** Các endpoint của file này theo thứ tự khai báo; giữ kiểu literal để `EndpointMap` suy ra kiểu theo `operationId`. */
export const socialEndpoints = [
  defineEndpoint({
    operationId: "getFeed",
    method: "GET",
    path: "/feed",
    tag,
    summary: "Bảng tin: bài từ user/space đang theo dõi, mới trước",
    auth: "user",
    permission: "đã đăng nhập",
    query: CursorQuery,
    response: page(Post),
  }),
  defineEndpoint({
    operationId: "createPost",
    method: "POST",
    path: "/posts",
    tag,
    summary: "Đăng bài (kèm recapSource thì đăng thành recap)",
    auth: "user",
    permission: "đã đăng nhập; spaceId thì phải là member",
    body: CreatePostRequest,
    response: Post,
    status: 201,
    rateLimit: [{ limit: 10, window: "hour", scope: "user" }],
  }),
  defineEndpoint({
    operationId: "getPost",
    method: "GET",
    path: "/posts/:postId",
    tag,
    summary: "Xem một bài",
    auth: "optional",
    permission: "theo quyền xem space của bài",
    params: P.postId,
    response: Post,
  }),
  defineEndpoint({
    operationId: "updatePost",
    method: "PATCH",
    path: "/posts/:postId",
    tag,
    summary: "Sửa bài",
    auth: "user",
    permission: "tác giả",
    params: P.postId,
    body: UpdatePostRequest,
    response: Post,
  }),
  defineEndpoint({
    operationId: "deletePost",
    method: "DELETE",
    path: "/posts/:postId",
    tag,
    summary: "Xoá bài",
    auth: "user",
    permission: "tác giả hoặc owner/admin của space",
    params: P.postId,
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "listUserPosts",
    method: "GET",
    path: "/users/:userId/posts",
    tag,
    summary: "Bài của một user",
    auth: "optional",
    permission: "ai cũng xem được (bài trong space riêng tư bị lọc)",
    params: z.object({ userId: Id }),
    query: CursorQuery,
    response: page(Post),
  }),
  defineEndpoint({
    operationId: "listSpacePosts",
    method: "GET",
    path: "/spaces/:spaceId/posts",
    tag,
    summary: "Bài trong một space",
    auth: "optional",
    permission: "theo visibility của space",
    params: z.object({ spaceId: Id }),
    query: CursorQuery,
    response: page(Post),
  }),
  defineEndpoint({
    operationId: "listMyRecapDrafts",
    method: "GET",
    path: "/me/recaps",
    tag,
    summary: "Bản nháp recap chờ tôi đăng (nguồn tôi có mặt, chưa ai đăng, trong 7 ngày gần nhất)",
    auth: "user",
    permission: "chính mình",
    query: CursorQuery,
    response: page(RecapDraft),
  }),
  defineEndpoint({
    operationId: "getRecapDraft",
    method: "GET",
    path: "/recap-drafts/:sourceKind/:sourceId",
    tag,
    summary: "Dựng bản nháp recap của một nguồn",
    auth: "user",
    permission: "người có mặt ở nguồn đó",
    params: z.object({ sourceKind: z.enum(["gathering", "meetup", "focus_session"]), sourceId: Id }),
    response: RecapDraft,
  }),
  defineEndpoint({
    operationId: "listComments",
    method: "GET",
    path: "/comments",
    tag,
    summary: "Bình luận của một post, meetup hoặc file (cũ trước)",
    auth: "optional",
    permission: "theo quyền xem đối tượng",
    query: z.object({ targetKind: z.enum(COMMENT_TARGETS), targetId: Id, ...CursorQuery.shape }),
    response: page(Comment),
  }),
  defineEndpoint({
    operationId: "createComment",
    method: "POST",
    path: "/comments",
    tag,
    summary: "Bình luận",
    auth: "user",
    permission: "xem được đối tượng (meetup/file: member)",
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
    summary: "Xoá bình luận",
    auth: "user",
    permission: "tác giả, chủ đối tượng hoặc owner/admin",
    params: z.object({ commentId: Id }),
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "addReaction",
    method: "PUT",
    path: "/reactions",
    tag,
    summary: "Thả cảm xúc (idempotent)",
    auth: "user",
    permission: "xem được đối tượng",
    body: ReactionRequest,
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "removeReaction",
    method: "DELETE",
    path: "/reactions",
    tag,
    summary: "Gỡ cảm xúc",
    auth: "user",
    permission: "chính mình",
    query: ReactionRequest,
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "listNotifications",
    method: "GET",
    path: "/notifications",
    tag,
    summary: "Thông báo của tôi, mới trước",
    auth: "user",
    permission: "chính mình",
    query: z.object({ unreadOnly: z.stringbool().default(false), ...CursorQuery.shape }),
    response: page(Notification),
  }),
  defineEndpoint({
    operationId: "countUnreadNotifications",
    method: "GET",
    path: "/notifications/unread-count",
    tag,
    summary: "Số thông báo chưa đọc",
    auth: "user",
    permission: "chính mình",
    response: z.object({ unreadCount: z.int().nonnegative() }),
  }),
  defineEndpoint({
    operationId: "markNotificationsRead",
    method: "POST",
    path: "/notifications/read",
    tag,
    summary: "Đánh dấu đã đọc",
    auth: "user",
    permission: "chính mình",
    body: MarkNotificationsReadRequest,
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "createPushSubscription",
    method: "POST",
    path: "/push-subscriptions",
    tag,
    summary: "Đăng ký Web Push cho trình duyệt này",
    auth: "user",
    permission: "chính mình",
    body: PushSubscriptionRequest,
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "deletePushSubscription",
    method: "DELETE",
    path: "/push-subscriptions",
    tag,
    summary: "Huỷ Web Push",
    auth: "user",
    permission: "chính mình",
    query: z.object({ endpoint: z.url() }),
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "search",
    method: "GET",
    path: "/search",
    tag,
    summary: "Tìm user, space công khai, bài",
    auth: "optional",
    permission: "ai cũng gọi được; kết quả lọc theo quyền",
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
    summary: "Báo cáo file, bài, bình luận, tin nhắn, user, sổ lưu bút, space",
    auth: "user",
    permission: "xem được đối tượng",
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
    summary: "Báo cáo trong space chờ xử lý",
    auth: "user",
    permission: "owner/admin (theo 02-domain)",
    params: z.object({ spaceId: Id }),
    query: z.object({ state: z.enum(REPORT_STATES).optional(), ...CursorQuery.shape }),
    response: page(Report),
  }),
  defineEndpoint({
    operationId: "resolveReport",
    method: "PATCH",
    path: "/reports/:reportId",
    tag: tagMod,
    summary: "Xử lý báo cáo (gỡ nội dung hoặc bỏ qua)",
    auth: "user",
    permission: "owner/admin của space chứa đối tượng",
    params: z.object({ reportId: Id }),
    body: ResolveReportRequest,
    response: Report,
  }),
];

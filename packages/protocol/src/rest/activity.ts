/** Tài liệu, chat, cộng tác, sự kiện, tập trung, chuỗi, vườn, sổ lưu bút, media, cảm ơn. */
import { z } from "zod";
import {
  COLLAB_DOC_KINDS,
  FILE_SOURCES,
  FOCUS_END_REASONS,
  MEETUP_KINDS,
  MEETUP_VISIBILITIES,
  RSVP_ANSWERS,
  STREAK_KINDS,
  TREE_STATES,
} from "#src/enums.ts";
import {
  ChatChannel,
  CursorQuery,
  Id,
  IsoDate,
  IsoDateTime,
  MediaRoomName,
  page,
  Rhythm,
  Url,
  UserSummary,
} from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { defineEndpoint } from "./define.ts";
import { UploadTicket } from "./users.ts";

const SpaceParams = z.object({ spaceId: Id });
const FileParams = z.object({ fileId: Id });

/** Hằng số: các MIME được nhận khi tải file lên (kiểm tra cả đuôi và magic bytes): PDF, ảnh, Word/PowerPoint/Excel, văn bản, markdown, zip. */
export const FILE_CONTENT_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/plain",
  "text/markdown",
  "application/zip",
] as const;
/** Hằng số: dung lượng tối đa một file tải lên, 25 MB (tính bằng byte). */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/**
 * Một file trong tủ tài liệu của xóm hoặc trên kệ của một zone.
 * Tên schema trong OpenAPI là `File`; kèm người tải lên, đã ghim chưa, số lần mở và số lượt cảm ơn.
 */
export const FileDto = named(
  "File",
  z.object({
    fileId: Id,
    spaceId: Id,
    /** null = tủ tài liệu của space; có giá trị = kệ của zone. */
    zoneId: Id.nullable(),
    name: z.string().min(1).max(200),
    contentType: z.enum(FILE_CONTENT_TYPES),
    sizeBytes: z.int().nonnegative(),
    source: z.enum(FILE_SOURCES),
    uploader: UserSummary,
    pinned: z.boolean(),
    openCount: z.int().nonnegative(),
    thanksCount: z.int().nonnegative(),
    createdAt: IsoDateTime,
  }),
);
/** Kiểu của {@link FileDto}. */
export type FileDto = z.output<typeof FileDto>;
/** Body của `POST /spaces/:spaceId/files`: khai báo file sắp tải lên, tên, MIME, dung lượng, zone (null = tủ tài liệu) và nguồn. */
export const CreateFileRequest = named(
  "CreateFileRequest",
  z.object({
    name: z.string().trim().min(1).max(200),
    contentType: z.enum(FILE_CONTENT_TYPES),
    sizeBytes: z.int().positive().max(MAX_FILE_BYTES),
    zoneId: Id.nullable().default(null),
    source: z.enum(FILE_SOURCES).default("upload"),
  }),
);
/** Kiểu của {@link CreateFileRequest}. */
export type CreateFileRequest = z.input<typeof CreateFileRequest>;
/** Phản hồi của `POST /spaces/:spaceId/files`: `fileId` mới và {@link UploadTicket} để PUT nội dung lên R2. */
export const CreateFileResponse = named(
  "CreateFileResponse",
  z.object({ fileId: Id, ...UploadTicket.shape }),
);
/** Kiểu của {@link CreateFileResponse}. */
export type CreateFileResponse = z.output<typeof CreateFileResponse>;
/** URL GET ký ngắn hạn (5 phút, đề xuất) tại files.xom.app để tải một file. */
export const DownloadUrl = named(
  "DownloadUrl",
  z.object({ url: Url, expiresAt: IsoDateTime }),
  "URL GET ký ngắn hạn (5 phút, đề xuất) tại files.xom.app.",
);
/** Kiểu của {@link DownloadUrl}. */
export type DownloadUrl = z.output<typeof DownloadUrl>;
/** Hạn mức file: dung lượng đã dùng và tối đa, số file trên kệ và sức chứa của kệ (null nếu không áp dụng). */
export const FileQuota = named(
  "FileQuota",
  z.object({
    usedBytes: z.int().nonnegative(),
    maxBytes: z.int().positive(),
    shelfFileCount: z.int().nonnegative().nullable(),
    shelfCapacity: z.int().positive().nullable(),
  }),
);
/** Kiểu của {@link FileQuota}. */
export type FileQuota = z.output<typeof FileQuota>;

/**
 * Một tin nhắn chat (kênh xóm, zone hoặc tin nhắn riêng).
 * Tên schema trong OpenAPI là `ChatMessage`; có thể đính kèm file.
 */
export const ChatMessageDto = named(
  "ChatMessage",
  z.object({
    chatMessageId: Id,
    channel: ChatChannel,
    spaceId: Id.nullable(),
    zoneId: Id.nullable(),
    sender: UserSummary,
    toUserId: Id.nullable(),
    text: z.string().max(2000),
    fileId: Id.nullable(),
    createdAt: IsoDateTime,
  }),
);
/** Kiểu của {@link ChatMessageDto}. */
export type ChatMessageDto = z.output<typeof ChatMessageDto>;
/** Một cuộc trò chuyện riêng: người kia, tin nhắn cuối và số tin chưa đọc. */
export const DmThread = named(
  "DmThread",
  z.object({ withUser: UserSummary, lastMessage: ChatMessageDto, unreadCount: z.int().nonnegative() }),
);
/** Kiểu của {@link DmThread}. */
export type DmThread = z.output<typeof DmThread>;

/**
 * Một tài liệu soạn chung (Yjs) gắn với xóm, đồ vật hoặc zone.
 * `name` là tên tài liệu Yjs dùng để mở kết nối cộng tác; `textPreview` là đoạn xem trước.
 */
export const CollabDoc = named(
  "CollabDoc",
  z.object({
    collabDocId: Id,
    kind: z.enum(COLLAB_DOC_KINDS),
    /** Tên tài liệu Yjs: space/{spaceId}/{kind}/{collabDocId}. */
    name: z.string(),
    title: z.string().max(120),
    spaceItemId: Id.nullable(),
    zoneId: Id.nullable(),
    textPreview: z.string().max(500),
    updatedAt: IsoDateTime,
  }),
);
/** Kiểu của {@link CollabDoc}. */
export type CollabDoc = z.output<typeof CollabDoc>;
/** Body của `POST /spaces/:spaceId/collab-docs`: loại, tiêu đề và nơi gắn (đồ vật, zone hoặc sự kiện). */
export const CreateCollabDocRequest = named(
  "CreateCollabDocRequest",
  z.object({
    kind: z.enum(COLLAB_DOC_KINDS),
    title: z.string().trim().min(1).max(120),
    spaceItemId: Id.optional(),
    zoneId: Id.optional(),
    meetupId: Id.optional(),
  }),
);
/** Kiểu của {@link CreateCollabDocRequest}. */
export type CreateCollabDocRequest = z.input<typeof CreateCollabDocRequest>;

/**
 * Một sự kiện (meetup) trong xóm: lịch, người tổ chức, zone, đếm RSVP và trạng thái huỷ.
 * Có thể lặp theo RRULE và tự bật nhịp chung khi bắt đầu.
 */
export const Meetup = named(
  "Meetup",
  z.object({
    meetupId: Id,
    spaceId: Id,
    title: z.string().min(1).max(120),
    description: z.string().max(5000),
    kind: z.enum(MEETUP_KINDS),
    visibility: z.enum(MEETUP_VISIBILITIES),
    host: UserSummary,
    zoneId: Id.nullable(),
    /** Giữ chỗ zone trong giờ sự kiện. */
    reserveZone: z.boolean(),
    startsAt: IsoDateTime,
    endsAt: IsoDateTime,
    /** RRULE (RFC 5545), null nếu không lặp. */
    rrule: z.string().max(500).nullable(),
    /** Tự bật nhịp chung khi bắt đầu. */
    autoRhythm: z.enum(["25_5", "50_10"]).nullable(),
    /** Ghi chú biên bản tự mở. */
    notesCollabDocId: Id.nullable(),
    rsvpCounts: z.object({
      yes: z.int().nonnegative(),
      maybe: z.int().nonnegative(),
      no: z.int().nonnegative(),
    }),
    myRsvp: z.enum(RSVP_ANSWERS).nullable(),
    cancelledAt: IsoDateTime.nullable(),
    createdAt: IsoDateTime,
  }),
);
/** Kiểu của {@link Meetup}. */
export type Meetup = z.output<typeof Meetup>;
/** Body của `POST /spaces/:spaceId/meetups`: tiêu đề, loại, quyền xem, giờ bắt đầu/kết thúc, zone, lặp lại và danh sách người được mời. */
export const CreateMeetupRequest = named(
  "CreateMeetupRequest",
  z.object({
    title: z.string().trim().min(1).max(120),
    description: z.string().max(5000).default(""),
    kind: z.enum(MEETUP_KINDS),
    visibility: z.enum(MEETUP_VISIBILITIES).default("members"),
    zoneId: Id.nullable().default(null),
    reserveZone: z.boolean().default(false),
    startsAt: IsoDateTime,
    endsAt: IsoDateTime,
    rrule: z.string().max(500).nullable().default(null),
    autoRhythm: z.enum(["25_5", "50_10"]).nullable().default(null),
    createNotes: z.boolean().default(false),
    /** Với visibility = invited. */
    inviteeIds: z.array(Id).max(500).default([]),
  }),
);
/** Kiểu của {@link CreateMeetupRequest}. */
export type CreateMeetupRequest = z.input<typeof CreateMeetupRequest>;
/** Body sửa từng phần sự kiện: mọi trường của {@link CreateMeetupRequest} đều tuỳ chọn. */
export const UpdateMeetupRequest = named("UpdateMeetupRequest", CreateMeetupRequest.partial());
/** Kiểu của {@link UpdateMeetupRequest}. */
export type UpdateMeetupRequest = z.input<typeof UpdateMeetupRequest>;
/** Body của `PUT /meetups/:meetupId/rsvp`: trả lời tham dự sự kiện, có (`yes`), có thể (`maybe`) hoặc không (`no`). */
export const RsvpRequest = named("RsvpRequest", z.object({ answer: z.enum(RSVP_ANSWERS) }));
/** Kiểu của {@link RsvpRequest}. */
export type RsvpRequest = z.input<typeof RsvpRequest>;
/** Câu trả lời tham dự của một người cho sự kiện. */
export const MeetupRsvp = named(
  "MeetupRsvp",
  z.object({ user: UserSummary, answer: z.enum(RSVP_ANSWERS), updatedAt: IsoDateTime }),
);
/** Kiểu của {@link MeetupRsvp}. */
export type MeetupRsvp = z.output<typeof MeetupRsvp>;
/** Điểm danh thực tế của một người ở sự kiện: lúc đầu tiên có mặt, số phút và có đến đúng giờ không. */
export const MeetupAttendance = named(
  "MeetupAttendance",
  z.object({
    user: UserSummary,
    firstSeenAt: IsoDateTime,
    minutes: z.int().nonnegative(),
    onTime: z.boolean(),
  }),
);
/** Kiểu của {@link MeetupAttendance}. */
export type MeetupAttendance = z.output<typeof MeetupAttendance>;
/** Link lịch .ics riêng của user (một chiều, chứa token bí mật) để thêm vào ứng dụng lịch. */
export const CalendarFeed = named(
  "CalendarFeed",
  z.object({ url: Url }),
  "Link .ics riêng của user (một chiều, chứa token bí mật).",
);
/** Kiểu của {@link CalendarFeed}. */
export type CalendarFeed = z.output<typeof CalendarFeed>;

/** Một phiên tập trung của user: nhịp, nhãn, thời gian, số phút tập trung thực và lý do kết thúc. */
export const FocusSession = named(
  "FocusSession",
  z.object({
    focusSessionId: Id,
    spaceId: Id.nullable(),
    zoneId: Id.nullable(),
    rhythm: Rhythm,
    label: z.string().max(80).nullable(),
    startedAt: IsoDateTime,
    endedAt: IsoDateTime.nullable(),
    focusedMinutes: z.int().nonnegative(),
    endReason: z.enum(FOCUS_END_REASONS).nullable(),
  }),
);
/** Kiểu của {@link FocusSession}. */
export type FocusSession = z.output<typeof FocusSession>;
/** Thống kê tập trung của tôi: phút hôm nay, phút tuần này và số phút theo từng ngày. */
export const FocusStats = named(
  "FocusStats",
  z.object({
    todayMinutes: z.int().nonnegative(),
    weekMinutes: z.int().nonnegative(),
    daily: z.array(z.object({ date: IsoDate, minutes: z.int().nonnegative() })),
  }),
);
/** Kiểu của {@link FocusStats}. */
export type FocusStats = z.output<typeof FocusStats>;
/** Body của `POST /me/focus-confirmations`: xác nhận "còn ở đây" khi được hỏi thăm trong phiên tập trung (`checkId` là lần hỏi thăm). */
export const FocusConfirmRequest = named(
  "FocusConfirmRequest",
  z.object({ focusSessionId: Id, checkId: Id }),
);
/** Kiểu của {@link FocusConfirmRequest}. */
export type FocusConfirmRequest = z.input<typeof FocusConfirmRequest>;

/** Một chuỗi ngày liên tiếp (của riêng tôi hoặc cặp với một bạn): chuỗi hiện tại, dài nhất, đã đạt hôm nay chưa và số lượt đóng băng còn lại. */
export const Streak = named(
  "Streak",
  z.object({
    kind: z.enum(STREAK_KINDS),
    partner: UserSummary.nullable(),
    current: z.int().nonnegative(),
    longest: z.int().nonnegative(),
    lastActiveDate: IsoDate.nullable(),
    /** Đã đạt điều kiện hôm nay chưa (≥ 25 phút tập trung hoặc tụ họp). */
    todayDone: z.boolean(),
    freezesLeft: z.int().nonnegative(),
  }),
);
/** Kiểu của {@link Streak}. */
export type Streak = z.output<typeof Streak>;
/** Một cây trong vườn, mọc từ một phiên tập trung: chủ cây, loài, trạng thái và ngày trồng. */
export const Tree = named(
  "Tree",
  z.object({
    treeId: Id,
    owner: UserSummary,
    focusSessionId: Id,
    species: z.string(),
    state: z.enum(TREE_STATES),
    plantedAt: IsoDateTime,
  }),
);
/** Kiểu của {@link Tree}. */
export type Tree = z.output<typeof Tree>;
/** Một lời nhắn trong sổ lưu bút của xóm. */
export const GuestbookEntry = named(
  "GuestbookEntry",
  z.object({ guestbookEntryId: Id, author: UserSummary, text: z.string().max(500), createdAt: IsoDateTime }),
);
/** Kiểu của {@link GuestbookEntry}. */
export type GuestbookEntry = z.output<typeof GuestbookEntry>;
/** Body của `POST /spaces/:spaceId/guestbook-entries`: viết lời nhắn vào sổ lưu bút (tối đa 500 ký tự). */
export const CreateGuestbookEntryRequest = named(
  "CreateGuestbookEntryRequest",
  z.object({ text: z.string().trim().min(1).max(500) }),
);
/** Kiểu của {@link CreateGuestbookEntryRequest}. */
export type CreateGuestbookEntryRequest = z.input<typeof CreateGuestbookEntryRequest>;

/** Body của `POST /spaces/:spaceId/media-tokens`: tên phòng media (LiveKit) muốn vào. */
export const MediaTokenRequest = named("MediaTokenRequest", z.object({ mediaRoom: MediaRoomName }));
/** Kiểu của {@link MediaTokenRequest}. */
export type MediaTokenRequest = z.input<typeof MediaTokenRequest>;
/** MediaToken LiveKit cho một phòng media, hết hạn 1 giờ: địa chỉ, token, hạn và quyền phát (`canPublish`). */
export const MediaGrant = named(
  "MediaGrant",
  z.object({
    mediaRoom: MediaRoomName,
    url: Url,
    token: z.string(),
    expiresAt: IsoDateTime,
    canPublish: z.boolean(),
  }),
  "MediaToken LiveKit, hết hạn 1 giờ.",
);
/** Kiểu của {@link MediaGrant}. */
export type MediaGrant = z.output<typeof MediaGrant>;
/**
 * Một lượt cảm ơn từ người này gửi người kia, có thể kèm file được cảm ơn.
 * Cảm ơn có thể thưởng Xu theo giới hạn mỗi ngày.
 */
export const Thanks = named(
  "Thanks",
  z.object({
    thanksId: Id,
    from: UserSummary,
    to: UserSummary,
    fileId: Id.nullable(),
    createdAt: IsoDateTime,
  }),
);
/** Kiểu của {@link Thanks}. */
export type Thanks = z.output<typeof Thanks>;

// ---------- endpoint ----------
const tagF = "files";
const tagC = "chat";
const tagD = "collab";
const tagE = "meetups";
const MeetupParams = z.object({ meetupId: Id });
const tagA = "activity";
const tagMedia = "media";
/** Các endpoint của file này theo thứ tự khai báo; giữ kiểu literal để `EndpointMap` suy ra kiểu theo `operationId`. */
export const activityEndpoints = [
  defineEndpoint({
    operationId: "createFile",
    method: "POST",
    path: "/spaces/:spaceId/files",
    tag: tagF,
    summary: "Xin URL PUT ký sẵn để tải file lên R2 (5 phút)",
    auth: "user",
    permission: "member; kệ: vào được zone",
    params: SpaceParams,
    body: CreateFileRequest,
    response: CreateFileResponse,
    status: 201,
    rateLimit: [{ limit: 30, window: "hour", scope: "user" }],
    notes: "413 file_too_large, 415 file_type_not_allowed, 409 quota_exceeded.",
  }),
  defineEndpoint({
    operationId: "completeFile",
    method: "POST",
    path: "/files/:fileId/complete",
    tag: tagF,
    summary: "Báo đã tải lên xong; server kiểm tra kích thước thật và magic bytes",
    auth: "user",
    permission: "người tải lên",
    params: FileParams,
    response: FileDto,
    notes: "Phát file.added → files:changed.",
  }),
  defineEndpoint({
    operationId: "listSpaceFiles",
    method: "GET",
    path: "/spaces/:spaceId/files",
    tag: tagF,
    summary: "File trong tủ (zoneId trống) hoặc kệ của zone",
    auth: "user",
    permission: "member/guest; kệ: vào được zone",
    params: SpaceParams,
    query: z.object({
      zoneId: Id.optional(),
      source: z.enum(FILE_SOURCES).optional(),
      pinned: z.stringbool().optional(),
      ...CursorQuery.shape,
    }),
    response: page(FileDto),
  }),
  defineEndpoint({
    operationId: "getFileQuota",
    method: "GET",
    path: "/spaces/:spaceId/file-quota",
    tag: tagF,
    summary: "Dung lượng đã dùng",
    auth: "user",
    permission: "member",
    params: SpaceParams,
    query: z.object({ zoneId: Id.optional() }),
    response: FileQuota,
  }),
  defineEndpoint({
    operationId: "getFile",
    method: "GET",
    path: "/files/:fileId",
    tag: tagF,
    summary: "Thông tin file",
    auth: "user",
    permission: "xem được tủ/kệ chứa file",
    params: FileParams,
    response: FileDto,
  }),
  defineEndpoint({
    operationId: "getFileDownload",
    method: "GET",
    path: "/files/:fileId/download",
    tag: tagF,
    summary: "URL tải xuống ký ngắn hạn",
    auth: "user",
    permission: "xem được tủ/kệ chứa file",
    params: FileParams,
    response: DownloadUrl,
    notes: "Ghi file_opens, phát file.opened.",
  }),
  defineEndpoint({
    operationId: "pinFile",
    method: "PUT",
    path: "/files/:fileId/pin",
    tag: tagF,
    summary: "Ghim file lên tường zone (kệ cấp 2+, tối đa 3)",
    auth: "user",
    permission: "người trong zone; owner/admin (theo 02-domain)",
    params: FileParams,
    response: FileDto,
  }),
  defineEndpoint({
    operationId: "unpinFile",
    method: "DELETE",
    path: "/files/:fileId/pin",
    tag: tagF,
    summary: "Bỏ ghim",
    auth: "user",
    permission: "như ghim",
    params: FileParams,
    response: FileDto,
  }),
  defineEndpoint({
    operationId: "deleteFile",
    method: "DELETE",
    path: "/files/:fileId",
    tag: tagF,
    summary: "Xoá file (xoá mềm 30 ngày)",
    auth: "user",
    permission: "người tải lên hoặc owner/admin",
    params: FileParams,
    response: null,
    status: 204,
  }),

  defineEndpoint({
    operationId: "listSpaceChat",
    method: "GET",
    path: "/spaces/:spaceId/chat-messages",
    tag: tagC,
    summary: "Lịch sử chat kênh space hoặc zone, mới trước",
    auth: "user",
    permission: "member/guest; zone private: có quyền vào zone",
    params: SpaceParams,
    query: z.object({ channel: z.enum(["space", "zone"]), zoneId: Id.optional(), ...CursorQuery.shape }),
    response: page(ChatMessageDto),
  }),
  defineEndpoint({
    operationId: "listDmThreads",
    method: "GET",
    path: "/me/dm-threads",
    tag: tagC,
    summary: "Các cuộc trò chuyện riêng",
    auth: "user",
    permission: "chính mình",
    query: CursorQuery,
    response: page(DmThread),
  }),
  defineEndpoint({
    operationId: "listDmMessages",
    method: "GET",
    path: "/me/dm-threads/:userId",
    tag: tagC,
    summary: "Tin riêng với một người, mới trước",
    auth: "user",
    permission: "một trong hai người",
    params: z.object({ userId: Id }),
    query: CursorQuery,
    response: page(ChatMessageDto),
  }),
  defineEndpoint({
    operationId: "deleteChatMessage",
    method: "DELETE",
    path: "/chat-messages/:chatMessageId",
    tag: tagC,
    summary: "Xoá tin (người gửi hoặc owner/admin)",
    auth: "user",
    permission: "người gửi hoặc owner/admin",
    params: z.object({ chatMessageId: Id }),
    response: null,
    status: 204,
    notes: "World gửi chat:removed.",
  }),

  defineEndpoint({
    operationId: "listCollabDocs",
    method: "GET",
    path: "/spaces/:spaceId/collab-docs",
    tag: tagD,
    summary: "Bảng trắng và ghi chú của space",
    auth: "user",
    permission: "member/guest",
    params: SpaceParams,
    query: z.object({ kind: z.enum(COLLAB_DOC_KINDS).optional(), ...CursorQuery.shape }),
    response: page(CollabDoc),
  }),
  defineEndpoint({
    operationId: "createCollabDoc",
    method: "POST",
    path: "/spaces/:spaceId/collab-docs",
    tag: tagD,
    summary: "Tạo ghi chú/bảng trắng",
    auth: "user",
    permission: "member",
    params: SpaceParams,
    body: CreateCollabDocRequest,
    response: CollabDoc,
    status: 201,
    notes: "Nội dung đồng bộ qua apps/collab (Hocuspocus), xác thực bằng AccessToken.",
  }),

  defineEndpoint({
    operationId: "listMeetups",
    method: "GET",
    path: "/spaces/:spaceId/meetups",
    tag: tagE,
    summary: "Sự kiện trong khoảng thời gian (đã bung lặp lại)",
    auth: "user",
    permission: "member/guest (sự kiện invited: người được mời)",
    params: SpaceParams,
    query: z.object({ from: IsoDateTime, to: IsoDateTime }),
    response: z.object({ items: z.array(Meetup) }),
  }),
  defineEndpoint({
    operationId: "createMeetup",
    method: "POST",
    path: "/spaces/:spaceId/meetups",
    tag: tagE,
    summary: "Tạo sự kiện",
    auth: "user",
    permission: "member (giữ chỗ zone: owner/admin, theo 02-domain)",
    params: SpaceParams,
    body: CreateMeetupRequest,
    response: Meetup,
    status: 201,
    idempotent: true,
  }),
  defineEndpoint({
    operationId: "getMeetup",
    method: "GET",
    path: "/meetups/:meetupId",
    tag: tagE,
    summary: "Một sự kiện",
    auth: "user",
    permission: "member/guest",
    params: MeetupParams,
    response: Meetup,
  }),
  defineEndpoint({
    operationId: "updateMeetup",
    method: "PATCH",
    path: "/meetups/:meetupId",
    tag: tagE,
    summary: "Sửa sự kiện",
    auth: "user",
    permission: "host hoặc owner/admin",
    params: MeetupParams,
    body: UpdateMeetupRequest,
    response: Meetup,
  }),
  defineEndpoint({
    operationId: "cancelMeetup",
    method: "DELETE",
    path: "/meetups/:meetupId",
    tag: tagE,
    summary: "Huỷ sự kiện",
    auth: "user",
    permission: "host hoặc owner/admin",
    params: MeetupParams,
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "setRsvp",
    method: "PUT",
    path: "/meetups/:meetupId/rsvp",
    tag: tagE,
    summary: "Trả lời tham gia / có thể / không",
    auth: "user",
    permission: "member/guest",
    params: MeetupParams,
    body: RsvpRequest,
    response: Meetup,
  }),
  defineEndpoint({
    operationId: "listRsvps",
    method: "GET",
    path: "/meetups/:meetupId/rsvps",
    tag: tagE,
    summary: "Ai trả lời gì",
    auth: "user",
    permission: "member/guest",
    params: MeetupParams,
    response: z.object({ items: z.array(MeetupRsvp) }),
  }),
  defineEndpoint({
    operationId: "listAttendance",
    method: "GET",
    path: "/meetups/:meetupId/attendance",
    tag: tagE,
    summary: "Danh sách có mặt thật (từ zone_visits)",
    auth: "user",
    permission: "member",
    params: MeetupParams,
    response: z.object({ items: z.array(MeetupAttendance) }),
  }),
  defineEndpoint({
    operationId: "getCalendarFeed",
    method: "GET",
    path: "/me/calendar-feed",
    tag: tagE,
    summary: "Link .ics của tôi",
    auth: "user",
    permission: "chính mình",
    response: CalendarFeed,
  }),
  defineEndpoint({
    operationId: "rotateCalendarFeed",
    method: "POST",
    path: "/me/calendar-feed/rotate",
    tag: tagE,
    summary: "Đổi link .ics (link cũ hết hiệu lực)",
    auth: "user",
    permission: "chính mình",
    response: CalendarFeed,
  }),
  defineEndpoint({
    operationId: "downloadCalendarFeed",
    method: "GET",
    path: "/calendar-feeds/:feedToken",
    tag: tagE,
    summary: "Nội dung .ics cho Google/Apple Calendar",
    auth: "public",
    permission: "có token bí mật trong link",
    params: z.object({ feedToken: z.string().min(16).max(128) }),
    response: z.string(),
    contentType: "text/calendar",
    rateLimit: [{ limit: 60, window: "hour", scope: "token" }],
  }),

  defineEndpoint({
    operationId: "listMyFocusSessions",
    method: "GET",
    path: "/me/focus-sessions",
    tag: tagA,
    summary: "Lịch sử phiên tập trung",
    auth: "user",
    permission: "chính mình",
    query: CursorQuery,
    response: page(FocusSession),
  }),
  defineEndpoint({
    operationId: "getMyFocusStats",
    method: "GET",
    path: "/me/focus-stats",
    tag: tagA,
    summary: "Số phút tập trung theo ngày",
    auth: "user",
    permission: "chính mình",
    query: z.object({ days: z.coerce.number().int().min(1).max(365).default(7) }),
    response: FocusStats,
  }),
  defineEndpoint({
    operationId: "confirmFocus",
    method: "POST",
    path: "/me/focus-confirmations",
    tag: tagA,
    summary: "Trả lời hỏi thăm từ thông báo đẩy",
    auth: "user",
    permission: "chủ phiên",
    body: FocusConfirmRequest,
    response: null,
    status: 204,
    notes: "api phát focus.confirmed; world (chủ focus_sessions) áp vào phiên.",
  }),
  defineEndpoint({
    operationId: "listMyStreaks",
    method: "GET",
    path: "/me/streaks",
    tag: tagA,
    summary: "Chuỗi và chuỗi đôi",
    auth: "user",
    permission: "chính mình",
    response: z.object({ items: z.array(Streak) }),
  }),
  defineEndpoint({
    operationId: "listTrees",
    method: "GET",
    path: "/spaces/:spaceId/trees",
    tag: tagA,
    summary: "Vườn của space",
    auth: "user",
    permission: "member/guest",
    params: SpaceParams,
    query: CursorQuery,
    response: page(Tree),
  }),
  defineEndpoint({
    operationId: "listGuestbook",
    method: "GET",
    path: "/spaces/:spaceId/guestbook-entries",
    tag: tagA,
    summary: "Sổ lưu bút",
    auth: "optional",
    permission: "space public",
    params: SpaceParams,
    query: CursorQuery,
    response: page(GuestbookEntry),
  }),
  defineEndpoint({
    operationId: "createGuestbookEntry",
    method: "POST",
    path: "/spaces/:spaceId/guestbook-entries",
    tag: tagA,
    summary: "Để lại lời nhắn",
    auth: "user",
    permission: "đã đăng nhập; space public",
    params: SpaceParams,
    body: CreateGuestbookEntryRequest,
    response: GuestbookEntry,
    status: 201,
    rateLimit: [{ limit: 1, window: "day", scope: "user_in_space" }],
  }),
  defineEndpoint({
    operationId: "deleteGuestbookEntry",
    method: "DELETE",
    path: "/guestbook-entries/:guestbookEntryId",
    tag: tagA,
    summary: "Xoá lời nhắn",
    auth: "user",
    permission: "tác giả hoặc owner/admin",
    params: z.object({ guestbookEntryId: Id }),
    response: null,
    status: 204,
  }),

  defineEndpoint({
    operationId: "createMediaToken",
    method: "POST",
    path: "/spaces/:spaceId/media-tokens",
    tag: tagMedia,
    summary: "Ký MediaToken (dự phòng; bình thường world gửi media:granted)",
    auth: "user",
    permission: "member/guest; zone-*: đang ở trong zone theo world",
    params: SpaceParams,
    body: MediaTokenRequest,
    response: MediaGrant,
    status: 201,
    rateLimit: [{ limit: 30, window: "minute", scope: "user" }],
  }),
  defineEndpoint({
    operationId: "livekitWebhook",
    method: "POST",
    path: "/webhooks/livekit",
    tag: tagMedia,
    summary: "Webhook LiveKit (participant, egress)",
    auth: "signature",
    permission: "chữ ký LiveKit",
    body: z.record(z.string(), z.unknown()),
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "health",
    method: "GET",
    path: "/health",
    tag: "ops",
    summary: "Kiểm tra sống",
    auth: "public",
    permission: "ai cũng gọi được",
    response: z.object({ ok: z.literal(true), version: z.string() }),
  }),
];

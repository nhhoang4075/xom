import { z } from "zod";
import {
  COLLAB_DOC_KINDS,
  FILE_SOURCES,
  FOCUS_END_REASONS,
  MEETUP_KINDS,
  MEETUP_VISIBILITIES,
  RECORDING_LIST_STATUSES,
  RSVP_ANSWERS,
  TREE_STATES,
} from "#src/enums.ts";
import {
  ChatChannel,
  ChatMentions,
  CursorQuery,
  Id,
  IsoDate,
  IsoDateTime,
  MediaRoomName,
  MeetupRsvpCounts,
  page,
  Rhythm,
  SpaceItem,
  TimeZone,
  Url,
  UserSummary,
} from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { defineEndpoint } from "./define.ts";
import { UploadTicket } from "./users.ts";

const SpaceParams = z.object({ spaceId: Id });
const FileParams = z.object({ fileId: Id });
const RecordingParams = z.object({ recordingId: Id });
const BoardPageParams = z.object({ boardPageId: Id });
const SpaceItemParams = z.object({ spaceItemId: Id });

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
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

const FileFolder = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[^/]*$/);

export const FileDto = named(
  "File",
  z.object({
    fileId: Id,
    spaceId: Id,
    zoneId: Id.nullable(),
    folder: FileFolder.nullable(),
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
export type FileDto = z.output<typeof FileDto>;
export const CHAT_IMAGE_CONTENT_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;

export const CreateFileRequest = named(
  "CreateFileRequest",
  z.object({
    name: z.string().trim().min(1).max(200),
    contentType: z.string(),
    sizeBytes: z.int().positive(),
    zoneId: Id.nullable().default(null),
    folder: FileFolder.nullable().default(null),
    source: z.enum(FILE_SOURCES).default("upload"),
  }),
);
export type CreateFileRequest = z.input<typeof CreateFileRequest>;
export const CreateFileResponse = named(
  "CreateFileResponse",
  z.object({ fileId: Id, ...UploadTicket.shape }),
);
export type CreateFileResponse = z.output<typeof CreateFileResponse>;
export const DownloadUrl = named(
  "DownloadUrl",
  z.object({ url: Url, expiresAt: IsoDateTime }),
  "Short-lived signed GET URL (5 minutes, proposed) at files.xom.app.",
);
export type DownloadUrl = z.output<typeof DownloadUrl>;
export const FilePreview = named(
  "FilePreview",
  z.object({ text: z.string(), truncated: z.boolean() }),
  "Text extracted from a cabinet file; truncated when only the beginning is included.",
);
export type FilePreview = z.output<typeof FilePreview>;
export const FileQuota = named(
  "FileQuota",
  z.object({
    usedBytes: z.int().nonnegative(),
    maxBytes: z.int().positive(),
    shelfFileCount: z.int().nonnegative().nullable(),
    shelfCapacity: z.int().positive().nullable(),
  }),
);
export type FileQuota = z.output<typeof FileQuota>;
export const RecordingDto = named(
  "Recording",
  z
    .object({
      recordingId: Id,
      status: z.enum(RECORDING_LIST_STATUSES),
      spaceId: Id,
      zoneId: Id,
      zoneName: z.string().min(1).max(40),
      startedBy: UserSummary.nullable(),
      startedAt: IsoDateTime,
      endedAt: IsoDateTime,
      durationMs: z.int().nonnegative(),
      sizeBytes: z.int().nonnegative().nullable(),
      expiresAt: IsoDateTime,
    })
    .refine((recording) => (recording.status === "ready") === (recording.sizeBytes !== null), {
      path: ["sizeBytes"],
    }),
  "A recording of a zone meeting that started and then stopped, kept 30 days after it ended. `sizeBytes` is set only when `ready`; while `processing` the MP4 is still being finished, and `failed` has no playable file. `durationMs` is the stored duration when `ready`, otherwise the time between start and stop.",
);
export type RecordingDto = z.output<typeof RecordingDto>;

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
    mentions: ChatMentions,
    mentionAll: z.boolean(),
    fileId: Id.nullable(),
    chatImageId: Id.optional(),
    createdAt: IsoDateTime,
  }),
);
export type ChatMessageDto = z.output<typeof ChatMessageDto>;
export const ChatMessageV2Dto = named(
  "ChatMessageV2",
  z.object({
    chatMessageId: Id,
    channel: ChatChannel,
    spaceId: Id.nullable(),
    zoneId: Id.nullable(),
    sender: UserSummary,
    toUserId: Id.nullable(),
    text: z.string().max(2000),
    mentions: ChatMentions,
    mentionAll: z.boolean(),
    fileIds: z.array(Id).max(5),
    chatImageIds: z.array(Id).max(5),
    createdAt: IsoDateTime,
  }),
);
export type ChatMessageV2Dto = z.output<typeof ChatMessageV2Dto>;
export const DmThread = named(
  "DmThread",
  z.object({ withUser: UserSummary, lastMessage: ChatMessageDto, unreadCount: z.int().nonnegative() }),
);
export type DmThread = z.output<typeof DmThread>;
export const DmThreadV2 = named(
  "DmThreadV2",
  z.object({ withUser: UserSummary, lastMessage: ChatMessageV2Dto, unreadCount: z.int().nonnegative() }),
);
export type DmThreadV2 = z.output<typeof DmThreadV2>;

export const COLLAB_TEXT_PREVIEW_MAX_LENGTH = 500;

export const CollabDoc = named(
  "CollabDoc",
  z.object({
    collabDocId: Id,
    kind: z.enum(COLLAB_DOC_KINDS),
    name: z.string(),
    title: z.string().max(120),
    spaceItemId: Id.nullable(),
    boardPageId: Id.nullable(),
    templateObjectKey: z.string().nullable(),
    zoneId: Id.nullable(),
    textPreview: z.string().max(COLLAB_TEXT_PREVIEW_MAX_LENGTH),
    updatedAt: IsoDateTime,
  }),
);
export type CollabDoc = z.output<typeof CollabDoc>;

export const BOARD_PAGE_NAME_MAX_LENGTH = 60;

const BoardPageName = z.string().trim().min(1).max(BOARD_PAGE_NAME_MAX_LENGTH);

export const BoardPage = named(
  "BoardPage",
  z.object({
    id: Id,
    name: BoardPageName,
    createdBy: Id.nullable(),
    createdAt: IsoDateTime,
    updatedAt: IsoDateTime,
    shownOn: z.object({ spaceItemId: Id, title: z.string().max(120) }).nullable(),
    inUse: z.boolean(),
  }),
  "A saved whiteboard page of a xóm. `shownOn` is the Board that shows it (null when no Board does). `inUse` is true while someone has the page open, as counted by apps/collab; it is also true when apps/collab cannot be reached.",
);
export type BoardPage = z.output<typeof BoardPage>;

export const ListBoardPagesResponse = named(
  "ListBoardPagesResponse",
  z.object({ items: z.array(BoardPage) }),
);
export type ListBoardPagesResponse = z.output<typeof ListBoardPagesResponse>;

export const CreateBoardPageRequest = named("CreateBoardPageRequest", z.object({ name: BoardPageName }));
export type CreateBoardPageRequest = z.input<typeof CreateBoardPageRequest>;

export const RenameBoardPageRequest = named("RenameBoardPageRequest", z.object({ name: BoardPageName }));
export type RenameBoardPageRequest = z.input<typeof RenameBoardPageRequest>;

export const ShowBoardPageRequest = named("ShowBoardPageRequest", z.object({ boardPageId: Id }));
export type ShowBoardPageRequest = z.input<typeof ShowBoardPageRequest>;

export const OpenBoardResponse = named(
  "OpenBoardResponse",
  z.object({ page: BoardPage.nullable() }),
  "`page` is the page the Board shows. It is null when the Board has none and no page could be created: the xóm is at its 30 pages, or the caller is a guest.",
);
export type OpenBoardResponse = z.output<typeof OpenBoardResponse>;

export const WHITEBOARD_LIBRARY_MAX_ITEMS = 200;
export const WHITEBOARD_LIBRARY_MAX_BODY_BYTES = 1024 * 1024;

export const LibraryItem = named(
  "LibraryItem",
  z.object({
    id: z.string().min(1).max(100),
    status: z.enum(["published", "unpublished"]),
    created: z.number(),
    name: z.string().max(200).optional(),
    elements: z.array(z.record(z.string(), z.unknown())),
  }),
  "An Excalidraw library item. `elements` are Excalidraw elements, kept as plain JSON objects.",
);
export type LibraryItem = z.output<typeof LibraryItem>;

export const WhiteboardLibrary = named(
  "WhiteboardLibrary",
  z.object({
    items: z.array(LibraryItem),
    version: z.int().nonnegative(),
    updatedAt: IsoDateTime.nullable(),
  }),
);
export type WhiteboardLibrary = z.output<typeof WhiteboardLibrary>;

export const UpdateWhiteboardLibraryRequest = named(
  "UpdateWhiteboardLibraryRequest",
  z.object({
    items: z.array(LibraryItem).max(WHITEBOARD_LIBRARY_MAX_ITEMS),
    baseVersion: z.int().nonnegative(),
  }),
);
export type UpdateWhiteboardLibraryRequest = z.input<typeof UpdateWhiteboardLibraryRequest>;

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
    reserveZone: z.boolean(),
    startsAt: IsoDateTime,
    endsAt: IsoDateTime,
    rrule: z.string().max(500).nullable(),
    occurrence: IsoDate,
    timezone: TimeZone,
    autoRhythm: z.enum(["25_5", "50_10"]).nullable(),
    createNotes: z.boolean(),
    notesCollabDocId: Id.nullable(),
    rsvpCounts: MeetupRsvpCounts,
    myRsvp: z.enum(RSVP_ANSWERS).nullable(),
    cancelledAt: IsoDateTime.nullable(),
    createdAt: IsoDateTime,
  }),
);
export type Meetup = z.output<typeof Meetup>;
const MeetupFields = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().max(5000),
  kind: z.enum(MEETUP_KINDS),
  visibility: z.enum(MEETUP_VISIBILITIES),
  zoneId: Id.nullable(),
  reserveZone: z.boolean(),
  startsAt: IsoDateTime,
  endsAt: IsoDateTime,
  rrule: z.string().max(500).nullable(),
  autoRhythm: z.enum(["25_5", "50_10"]).nullable(),
  createNotes: z.boolean(),
  inviteeIds: z.array(Id).max(500),
});
export const CreateMeetupRequest = named(
  "CreateMeetupRequest",
  MeetupFields.extend({
    description: MeetupFields.shape.description.default(""),
    visibility: MeetupFields.shape.visibility.default("members"),
    zoneId: MeetupFields.shape.zoneId.default(null),
    reserveZone: MeetupFields.shape.reserveZone.default(false),
    rrule: MeetupFields.shape.rrule.default(null),
    autoRhythm: MeetupFields.shape.autoRhythm.default(null),
    createNotes: MeetupFields.shape.createNotes.default(false),
    inviteeIds: MeetupFields.shape.inviteeIds.default([]),
  }),
);
export type CreateMeetupRequest = z.input<typeof CreateMeetupRequest>;
export const UpdateMeetupRequest = named("UpdateMeetupRequest", MeetupFields.partial());
export type UpdateMeetupRequest = z.input<typeof UpdateMeetupRequest>;
export const RsvpRequest = named("RsvpRequest", z.object({ answer: z.enum(RSVP_ANSWERS) }));
export type RsvpRequest = z.input<typeof RsvpRequest>;
export const MeetupRsvp = named(
  "MeetupRsvp",
  z.object({ user: UserSummary, answer: z.enum(RSVP_ANSWERS), updatedAt: IsoDateTime }),
);
export type MeetupRsvp = z.output<typeof MeetupRsvp>;
export const MeetupAttendance = named(
  "MeetupAttendance",
  z.object({
    user: UserSummary,
    firstSeenAt: IsoDateTime,
    minutes: z.int().nonnegative(),
    onTime: z.boolean(),
  }),
);
export type MeetupAttendance = z.output<typeof MeetupAttendance>;
export const CalendarFeed = named(
  "CalendarFeed",
  z.object({ url: Url }),
  "The user's private .ics link (one-way, contains a secret token).",
);
export type CalendarFeed = z.output<typeof CalendarFeed>;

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
export type FocusSession = z.output<typeof FocusSession>;
export const FocusStats = named(
  "FocusStats",
  z.object({
    todayMinutes: z.int().nonnegative(),
    weekMinutes: z.int().nonnegative(),
    daily: z.array(z.object({ date: IsoDate, minutes: z.int().nonnegative() })),
  }),
);
export type FocusStats = z.output<typeof FocusStats>;
export const FocusConfirmRequest = named(
  "FocusConfirmRequest",
  z.object({ focusSessionId: Id, checkId: Id }),
);
export type FocusConfirmRequest = z.input<typeof FocusConfirmRequest>;

export const Streak = named(
  "Streak",
  z.object({
    current: z.int().nonnegative(),
    longest: z.int().nonnegative(),
    lastActiveDate: IsoDate.nullable(),
    todayDone: z.boolean(),
    freezesLeft: z.int().nonnegative(),
  }),
);
export type Streak = z.output<typeof Streak>;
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
export type Tree = z.output<typeof Tree>;
export const GuestbookEntry = named(
  "GuestbookEntry",
  z.object({ guestbookEntryId: Id, author: UserSummary, text: z.string().max(500), createdAt: IsoDateTime }),
);
export type GuestbookEntry = z.output<typeof GuestbookEntry>;
export const CreateGuestbookEntryRequest = named(
  "CreateGuestbookEntryRequest",
  z.object({ text: z.string().trim().min(1).max(500) }),
);
export type CreateGuestbookEntryRequest = z.input<typeof CreateGuestbookEntryRequest>;

export const MediaTokenRequest = named("MediaTokenRequest", z.object({ mediaRoom: MediaRoomName }));
export type MediaTokenRequest = z.input<typeof MediaTokenRequest>;
export const MediaGrant = named(
  "MediaGrant",
  z.object({
    mediaRoom: MediaRoomName,
    url: Url,
    token: z.string(),
    expiresAt: IsoDateTime,
    canPublish: z.boolean(),
  }),
  "LiveKit MediaToken, expires after 10 minutes.",
);
export type MediaGrant = z.output<typeof MediaGrant>;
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
export type Thanks = z.output<typeof Thanks>;

const tagF = "files";
const tagC = "chat";
const tagD = "collab";
const tagE = "meetups";
const MeetupParams = z.object({ meetupId: Id });
const MeetupOccurrenceQuery = z.object({ occurrence: IsoDate.optional() });
const tagA = "activity";
const tagMedia = "media";
const tagR = "recordings";
export const activityEndpoints = [
  defineEndpoint({
    operationId: "createFile",
    method: "POST",
    path: "/spaces/:spaceId/files",
    tag: tagF,
    summary: "Request a presigned PUT URL to upload a file to R2 (5 minutes)",
    auth: "user",
    permission: "member; shelf: can enter the zone",
    params: SpaceParams,
    body: CreateFileRequest,
    response: CreateFileResponse,
    status: 201,
    rateLimit: [{ limit: 30, window: "hour", scope: "user" }],
    notes:
      "The service checks sizeBytes against MAX_FILE_BYTES (413 file_too_large) and contentType and the name's extension against FILE_CONTENT_TYPES (415 file_type_not_allowed); 409 quota_exceeded.",
  }),
  defineEndpoint({
    operationId: "completeFile",
    method: "POST",
    path: "/files/:fileId/complete",
    tag: tagF,
    summary: "Report that the upload finished; the server checks the real size and magic bytes",
    auth: "user",
    permission: "the uploader",
    params: FileParams,
    response: FileDto,
    notes: "Publishes file.added → files:changed.",
  }),
  defineEndpoint({
    operationId: "listSpaceFiles",
    method: "GET",
    path: "/spaces/:spaceId/files",
    tag: tagF,
    summary: "Files in the cabinet (empty zoneId) or on a zone's shelf",
    auth: "user",
    permission: "member/guest; shelf: can enter the zone; deleted=true: owner/admin",
    params: SpaceParams,
    query: z.object({
      zoneId: Id.optional(),
      source: z.enum(FILE_SOURCES).optional(),
      pinned: z.stringbool().optional(),
      q: z.string().trim().min(1).max(100).optional(),
      deleted: z.stringbool().optional(),
      ...CursorQuery.shape,
    }),
    response: page(FileDto),
    notes:
      "q: the file name contains it, letter case ignored. deleted=true: only files deleted within the last 30 days (the trash), owner/admin only, otherwise 403.",
  }),
  defineEndpoint({
    operationId: "getFileQuota",
    method: "GET",
    path: "/spaces/:spaceId/file-quota",
    tag: tagF,
    summary: "Storage used",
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
    summary: "File information",
    auth: "user",
    permission: "can view the cabinet/shelf that holds the file",
    params: FileParams,
    response: FileDto,
  }),
  defineEndpoint({
    operationId: "getFileDownload",
    method: "GET",
    path: "/files/:fileId/download",
    tag: tagF,
    summary: "Short-lived signed download URL",
    auth: "user",
    permission: "can view the cabinet/shelf that holds the file",
    params: FileParams,
    response: DownloadUrl,
    notes: "Records file_opens, publishes file.opened.",
  }),
  defineEndpoint({
    operationId: "getFilePreview",
    method: "GET",
    path: "/files/:fileId/preview",
    tag: tagF,
    summary: "Text preview of a text, Office or zip file",
    auth: "user",
    permission: "can view the cabinet/shelf that holds the file",
    params: FileParams,
    response: FilePreview,
    rateLimit: [{ limit: 30, window: "minute", scope: "user" }],
    notes: "Records file_opens, publishes file.opened, like the download.",
  }),
  defineEndpoint({
    operationId: "getChatImage",
    method: "GET",
    path: "/files/:fileId/chat-image",
    tag: tagF,
    summary: "Short-lived inline URL for a chat image",
    auth: "user",
    permission: "can view the cabinet that holds the chat image",
    params: FileParams,
    response: DownloadUrl,
    notes: "Does not record a file open or publish file.opened.",
  }),
  defineEndpoint({
    operationId: "pinFile",
    method: "PUT",
    path: "/files/:fileId/pin",
    tag: tagF,
    summary: "Pin a file to the zone wall (shelf level 2+, at most 3)",
    auth: "user",
    permission: "someone in the zone; owner/admin (per 02-domain)",
    params: FileParams,
    response: FileDto,
  }),
  defineEndpoint({
    operationId: "unpinFile",
    method: "DELETE",
    path: "/files/:fileId/pin",
    tag: tagF,
    summary: "Unpin",
    auth: "user",
    permission: "same as pinning",
    params: FileParams,
    response: FileDto,
  }),
  defineEndpoint({
    operationId: "restoreFile",
    method: "POST",
    path: "/files/:fileId/restore",
    tag: tagF,
    summary: "Restore a deleted file within 30 days",
    auth: "user",
    permission: "owner/admin",
    params: FileParams,
    response: FileDto,
    notes:
      "409 conflict when the file is not deleted; 404 not_found when it was deleted more than 30 days ago. Soft-deleted files already count toward the quota, so restoring does not change it.",
  }),
  defineEndpoint({
    operationId: "purgeFile",
    method: "DELETE",
    path: "/files/:fileId/permanent",
    tag: tagF,
    summary: "Permanently delete a file that is in the trash",
    auth: "user",
    permission: "owner/admin",
    params: FileParams,
    response: null,
    status: 204,
    notes:
      "409 conflict when the file is not in the trash. Removes the object and the row, so the quota is freed at once.",
  }),
  defineEndpoint({
    operationId: "deleteFile",
    method: "DELETE",
    path: "/files/:fileId",
    tag: tagF,
    summary: "Delete a file (30-day soft delete)",
    auth: "user",
    permission: "the uploader or owner/admin",
    params: FileParams,
    response: null,
    status: 204,
  }),

  defineEndpoint({
    operationId: "listSpaceChat",
    method: "GET",
    path: "/spaces/:spaceId/chat-messages",
    tag: tagC,
    summary: "Chat history of the space or zone channel, newest first",
    auth: "user",
    permission: "member/guest; private zone: allowed to enter the zone",
    params: SpaceParams,
    query: z.object({ channel: z.enum(["space", "zone"]), zoneId: Id.optional(), ...CursorQuery.shape }),
    response: page(ChatMessageDto),
    deprecated: true,
    replacedBy: "listSpaceChatV2",
  }),
  defineEndpoint({
    operationId: "listSpaceChatV2",
    method: "GET",
    path: "/spaces/:spaceId/chat-messages",
    version: 2,
    tag: tagC,
    summary: "Chat history of the space or zone channel, newest first",
    auth: "user",
    permission: "member/guest; private zone: allowed to enter the zone",
    params: SpaceParams,
    query: z.object({ channel: z.enum(["space", "zone"]), zoneId: Id.optional(), ...CursorQuery.shape }),
    response: page(ChatMessageV2Dto),
  }),
  defineEndpoint({
    operationId: "listDmThreads",
    method: "GET",
    path: "/me/dm-threads",
    tag: tagC,
    summary: "Direct message threads",
    auth: "user",
    permission: "self",
    query: CursorQuery,
    response: page(DmThread),
    deprecated: true,
    replacedBy: "listDmThreadsV2",
  }),
  defineEndpoint({
    operationId: "listDmThreadsV2",
    method: "GET",
    path: "/me/dm-threads",
    version: 2,
    tag: tagC,
    summary: "Direct message threads",
    auth: "user",
    permission: "self",
    query: CursorQuery,
    response: page(DmThreadV2),
  }),
  defineEndpoint({
    operationId: "listDmMessages",
    method: "GET",
    path: "/me/dm-threads/:userId",
    tag: tagC,
    summary: "Direct messages with one person, newest first",
    auth: "user",
    permission: "one of the two people",
    params: z.object({ userId: Id }),
    query: CursorQuery,
    response: page(ChatMessageDto),
    deprecated: true,
    replacedBy: "listDmMessagesV2",
  }),
  defineEndpoint({
    operationId: "listDmMessagesV2",
    method: "GET",
    path: "/me/dm-threads/:userId",
    version: 2,
    tag: tagC,
    summary: "Direct messages with one person, newest first",
    auth: "user",
    permission: "one of the two people",
    params: z.object({ userId: Id }),
    query: CursorQuery,
    response: page(ChatMessageV2Dto),
  }),
  defineEndpoint({
    operationId: "deleteChatMessage",
    method: "DELETE",
    path: "/chat-messages/:chatMessageId",
    tag: tagC,
    summary: "Delete a message (sender or owner/admin)",
    auth: "user",
    permission: "the sender or owner/admin",
    params: z.object({ chatMessageId: Id }),
    response: null,
    status: 204,
    notes: "World sends chat:removed.",
  }),

  defineEndpoint({
    operationId: "listCollabDocs",
    method: "GET",
    path: "/spaces/:spaceId/collab-docs",
    tag: tagD,
    summary: "Whiteboards and notes of the space",
    auth: "user",
    permission: "member/guest",
    params: SpaceParams,
    query: z.object({ kind: z.enum(COLLAB_DOC_KINDS).optional(), ...CursorQuery.shape }),
    response: page(CollabDoc),
  }),
  defineEndpoint({
    operationId: "listBoardPages",
    method: "GET",
    path: "/spaces/:spaceId/board-pages",
    tag: tagD,
    summary: "Saved whiteboard pages of the space",
    auth: "user",
    permission: "member/guest",
    params: SpaceParams,
    response: ListBoardPagesResponse,
    notes: "At most 30 pages, oldest first, no paging.",
  }),
  defineEndpoint({
    operationId: "createBoardPage",
    method: "POST",
    path: "/spaces/:spaceId/board-pages",
    tag: tagD,
    summary: "Create an empty whiteboard page",
    auth: "user",
    permission: "owner/admin/member (a guest is view only, per 02-domain)",
    params: SpaceParams,
    body: CreateBoardPageRequest,
    response: BoardPage,
    status: 201,
    notes: "409 `conflict` when the space already has 30 pages.",
  }),
  defineEndpoint({
    operationId: "renameBoardPage",
    method: "PATCH",
    path: "/board-pages/:boardPageId",
    tag: tagD,
    summary: "Rename a whiteboard page",
    auth: "user",
    permission: "owner/admin/member (a guest is view only, per 02-domain)",
    params: BoardPageParams,
    body: RenameBoardPageRequest,
    response: BoardPage,
  }),
  defineEndpoint({
    operationId: "deleteBoardPage",
    method: "DELETE",
    path: "/board-pages/:boardPageId",
    tag: tagD,
    summary: "Delete a whiteboard page for good",
    auth: "user",
    permission: "owner/admin/member (a guest is view only, per 02-domain)",
    params: BoardPageParams,
    response: null,
    status: 204,
    notes:
      "409 `conflict` while the page is `inUse`. The Board that showed it is left with no page. The saved drawing in `collab_docs` is not touched: api never writes it.",
  }),
  defineEndpoint({
    operationId: "duplicateBoardPage",
    method: "POST",
    path: "/board-pages/:boardPageId/duplicate",
    tag: tagD,
    summary: "Copy a whiteboard page",
    auth: "user",
    permission: "owner/admin/member (a guest is view only, per 02-domain)",
    params: BoardPageParams,
    response: BoardPage,
    status: 201,
    notes:
      "The copy is named `<name> (bản sao)`, shown on no Board, and has the same drawing at that moment. Allowed while the page is in use. 409 `conflict` at 30 pages. 503 `unavailable` when apps/collab cannot copy the drawing, and then no page is created.",
  }),
  defineEndpoint({
    operationId: "showBoardPage",
    method: "PUT",
    path: "/space-items/:spaceItemId/board-page",
    tag: tagD,
    summary: "Show a saved page on a whiteboard",
    auth: "user",
    permission: "owner/admin/member (a guest is view only, per 02-domain)",
    params: SpaceItemParams,
    body: ShowBoardPageRequest,
    response: SpaceItem,
    notes:
      "409 `conflict` when the page is `inUse` (also when apps/collab cannot be reached), when someone has this Board's current page open, or when another request took the page first. A page shown on another Board that nobody has open moves here and that Board is left with no page. The Board's previous page stays in the xóm. 404 for a page of another xóm.",
  }),
  defineEndpoint({
    operationId: "openBoard",
    method: "POST",
    path: "/space-items/:spaceItemId/board-page/open",
    tag: tagD,
    summary: "Open a whiteboard: its page, created empty on first open",
    auth: "user",
    permission: "member/guest (a guest never creates a page)",
    params: SpaceItemParams,
    response: OpenBoardResponse,
    notes:
      "A Board with no page gets a new empty page named `Trang N` (counted toward the 30). At 30 pages the Board is left without a page and `page` is null.",
  }),
  defineEndpoint({
    operationId: "getWhiteboardLibrary",
    method: "GET",
    path: "/spaces/:spaceId/whiteboard-library",
    tag: tagD,
    summary: "The shared whiteboard Library of the space",
    auth: "user",
    permission: "member/guest",
    params: SpaceParams,
    response: WhiteboardLibrary,
    notes: "A space with no saved Library returns `items: []`, `version: 0`, `updatedAt: null`.",
  }),
  defineEndpoint({
    operationId: "updateWhiteboardLibrary",
    method: "PUT",
    path: "/spaces/:spaceId/whiteboard-library",
    tag: tagD,
    summary: "Replace the shared whiteboard Library of the space",
    auth: "user",
    permission: "owner/admin/member (a guest is view only, per 02-domain)",
    params: SpaceParams,
    body: UpdateWhiteboardLibraryRequest,
    response: WhiteboardLibrary,
    notes:
      "Compare-and-set: `baseVersion` must equal the stored version, otherwise 409 `conflict` and nothing changes (the client merges by item id and retries). On success `version` grows by 1. At most 200 items; the request body is at most 1 MiB, larger answers 413 `payload_too_large`.",
  }),

  defineEndpoint({
    operationId: "listMeetups",
    method: "GET",
    path: "/spaces/:spaceId/meetups",
    tag: tagE,
    summary: "Meetups within a time range (recurrences expanded)",
    auth: "user",
    permission: "member/guest (invited meetups: the invitees)",
    params: SpaceParams,
    query: z.object({ from: IsoDateTime, to: IsoDateTime }),
    response: z.object({ items: z.array(Meetup) }),
    notes:
      "A repeating meetup returns one item per occurrence in the range: the same `meetupId`, `rrule` and RSVPs, with the `startsAt` and `endsAt` of that occurrence and the changes made to it alone. `occurrence` is its start date in `timezone` before any change, and names it in `updateMeetup` and `cancelMeetup`. An occurrence cancelled on its own carries `cancelledAt`; after the series is cancelled only occurrences that had not ended carry it. `notesCollabDocId` is the minutes note of that occurrence, null until it starts.",
  }),
  defineEndpoint({
    operationId: "createMeetup",
    method: "POST",
    path: "/spaces/:spaceId/meetups",
    tag: tagE,
    summary: "Create a meetup",
    auth: "user",
    permission: "member (reserving a zone also needs permission to enter it, per 02-domain)",
    params: SpaceParams,
    body: CreateMeetupRequest,
    response: Meetup,
    status: 201,
    idempotent: true,
    notes:
      "`rrule` accepts `FREQ=DAILY`, `FREQ=WEEKLY` (optional `BYDAY`, which must include the weekday of `startsAt`) or `FREQ=MONTHLY` (months without that day are skipped), with an optional `COUNT` (at most 52) or `UNTIL` (UTC date-time); without them the series has 52 occurrences. Days are computed in the time zone of the xóm at creation. Anything else answers 400 `validation_failed`. A reserved zone is checked for every occurrence.",
  }),
  defineEndpoint({
    operationId: "getMeetup",
    method: "GET",
    path: "/meetups/:meetupId",
    tag: tagE,
    summary: "One meetup",
    auth: "user",
    permission: "member/guest",
    params: MeetupParams,
    query: MeetupOccurrenceQuery,
    response: Meetup,
    notes:
      "Without `occurrence` this answers the event itself, for a repeating meetup its first occurrence. With `?occurrence=` it answers that occurrence of a repeating meetup with the changes made to it alone; 404 `not_found` when it is unknown.",
  }),
  defineEndpoint({
    operationId: "updateMeetup",
    method: "PATCH",
    path: "/meetups/:meetupId",
    tag: tagE,
    summary: "Edit a meetup",
    auth: "user",
    permission: "host or owner/admin",
    params: MeetupParams,
    query: MeetupOccurrenceQuery,
    body: UpdateMeetupRequest,
    response: Meetup,
    notes:
      "Without `occurrence` this edits the whole series: `startsAt` and `endsAt` are those of the first occurrence, and `rrule: null` stops the repetition. Only occurrences that have not started change: earlier ones keep their title, time, room and attendance, and after `rrule: null` they stay together with the next one. Changes made to one occurrence stay as long as its date is still in the series. With `?occurrence=` only that occurrence of a repeating meetup changes and is returned; it accepts `title`, `description`, `kind`, `zoneId`, `reserveZone`, `startsAt` and `endsAt`, anything else answers 400 `validation_failed`. An unknown occurrence answers 404 `not_found`; one that is over, is cancelled or would overlap another occurrence answers 409 `conflict`.",
  }),
  defineEndpoint({
    operationId: "cancelMeetup",
    method: "DELETE",
    path: "/meetups/:meetupId",
    tag: tagE,
    summary: "Cancel a meetup",
    auth: "user",
    permission: "host or owner/admin",
    params: MeetupParams,
    query: MeetupOccurrenceQuery,
    response: null,
    status: 204,
    notes:
      "Without `occurrence` the whole series is cancelled. With `?occurrence=` only that occurrence of a repeating meetup is; 404 `not_found` when it is unknown, 409 `conflict` when it is over.",
  }),
  defineEndpoint({
    operationId: "setRsvp",
    method: "PUT",
    path: "/meetups/:meetupId/rsvp",
    tag: tagE,
    summary: "Answer yes / maybe / no",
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
    summary: "Who answered what",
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
    summary: "Actual attendance list (from zone_visits)",
    auth: "user",
    permission: "member",
    params: MeetupParams,
    query: MeetupOccurrenceQuery,
    response: z.object({ items: z.array(MeetupAttendance) }),
    description:
      "For a repeating meetup, `?occurrence=` names the occurrence; without it the latest occurrence that has started is returned. An unknown occurrence answers 404 `not_found`.",
  }),
  defineEndpoint({
    operationId: "getCalendarFeed",
    method: "GET",
    path: "/me/calendar-feed",
    tag: tagE,
    summary: "My .ics link",
    auth: "user",
    permission: "self",
    response: CalendarFeed,
  }),
  defineEndpoint({
    operationId: "rotateCalendarFeed",
    method: "POST",
    path: "/me/calendar-feed/rotate",
    tag: tagE,
    summary: "Rotate the .ics link (the old link stops working)",
    auth: "user",
    permission: "self",
    response: CalendarFeed,
  }),
  defineEndpoint({
    operationId: "downloadCalendarFeed",
    method: "GET",
    path: "/calendar-feeds/:feedToken",
    tag: tagE,
    summary: ".ics content for Google/Apple Calendar",
    auth: "public",
    permission: "has the secret token in the link",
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
    summary: "Focus session history",
    auth: "user",
    permission: "self",
    query: CursorQuery,
    response: page(FocusSession),
  }),
  defineEndpoint({
    operationId: "getMyFocusStats",
    method: "GET",
    path: "/me/focus-stats",
    tag: tagA,
    summary: "Focused minutes per day",
    auth: "user",
    permission: "self",
    query: z.object({ days: z.coerce.number().int().min(1).max(365).default(7) }),
    response: FocusStats,
  }),
  defineEndpoint({
    operationId: "confirmFocus",
    method: "POST",
    path: "/me/focus-confirmations",
    tag: tagA,
    summary: "Answer a focus check from a push notification",
    auth: "user",
    permission: "the session owner",
    body: FocusConfirmRequest,
    response: null,
    status: 204,
    notes: "api publishes focus.confirmed; world (owner of focus_sessions) applies it to the session.",
  }),
  defineEndpoint({
    operationId: "listMyStreaks",
    method: "GET",
    path: "/me/streaks",
    tag: tagA,
    summary: "My streaks",
    auth: "user",
    permission: "self",
    response: z.object({ items: z.array(Streak) }),
  }),
  defineEndpoint({
    operationId: "listTrees",
    method: "GET",
    path: "/spaces/:spaceId/trees",
    tag: tagA,
    summary: "The space's garden",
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
    summary: "Guestbook",
    auth: "optional",
    permission: "public space",
    params: SpaceParams,
    query: CursorQuery,
    response: page(GuestbookEntry),
  }),
  defineEndpoint({
    operationId: "createGuestbookEntry",
    method: "POST",
    path: "/spaces/:spaceId/guestbook-entries",
    tag: tagA,
    summary: "Leave a message",
    auth: "user",
    permission: "signed in; public space",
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
    summary: "Delete a guestbook message",
    auth: "user",
    permission: "the author or owner/admin",
    params: z.object({ guestbookEntryId: Id }),
    response: null,
    status: 204,
  }),

  defineEndpoint({
    operationId: "createMediaToken",
    method: "POST",
    path: "/spaces/:spaceId/media-tokens",
    tag: tagMedia,
    summary: "Sign a MediaToken (fallback; normally world sends media:granted)",
    auth: "user",
    permission: "member/guest; zone-*: currently in the zone according to world",
    params: SpaceParams,
    body: MediaTokenRequest,
    response: MediaGrant,
    status: 201,
    rateLimit: [{ limit: 30, window: "minute", scope: "user" }],
  }),
  defineEndpoint({
    operationId: "listSpaceRecordings",
    method: "GET",
    path: "/spaces/:spaceId/recordings",
    tag: tagR,
    summary: "Stopped recordings of the space (processing, ready or failed), newest first",
    auth: "user",
    permission: "member",
    params: SpaceParams,
    query: CursorQuery,
    response: page(RecordingDto),
    notes:
      "Processing, ready and failed recordings that started, ended within the last 30 days and are not deleted, newest first. Cancelled recordings and failures before the start are not listed. Guests get 403.",
  }),
  defineEndpoint({
    operationId: "getRecordingDownload",
    method: "GET",
    path: "/recordings/:recordingId/download",
    tag: tagR,
    summary: "Short-lived signed download URL of a recording",
    auth: "user",
    permission: "member of the recording's space",
    params: RecordingParams,
    response: DownloadUrl,
    notes:
      "Content-Disposition: attachment. A recording that is not ready, deleted or older than 30 days is 404.",
  }),
  defineEndpoint({
    operationId: "getRecordingPlayback",
    method: "GET",
    path: "/recordings/:recordingId/playback",
    tag: tagR,
    summary: "Short-lived signed URL to play a recording in the app",
    auth: "user",
    permission: "member of the recording's space",
    params: RecordingParams,
    response: DownloadUrl,
    notes:
      "Same access and lifetime as getRecordingDownload, with Content-Disposition: inline and Content-Type: video/mp4 so a video element can play and seek it. A recording that is not ready, deleted or older than 30 days is 404.",
  }),
  defineEndpoint({
    operationId: "deleteRecording",
    method: "DELETE",
    path: "/recordings/:recordingId",
    tag: tagR,
    summary: "Delete a recording before its 30 days are up",
    auth: "user",
    permission: "owner/admin",
    params: RecordingParams,
    response: null,
    status: 204,
    notes: "Sets deleted_at; the cleanup job removes the object and the row.",
  }),
  defineEndpoint({
    operationId: "livekitWebhook",
    method: "POST",
    path: "/webhooks/livekit",
    tag: tagMedia,
    summary: "LiveKit webhook (participant, egress)",
    notes: "egress_ended of a recording publishes recording.egress_ended.",
    auth: "signature",
    permission: "LiveKit signature",
    body: z.record(z.string(), z.unknown()),
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "health",
    method: "GET",
    path: "/health",
    tag: "ops",
    summary: "Liveness check",
    auth: "public",
    permission: "anyone can call",
    response: z.object({ ok: z.literal(true), version: z.string() }),
  }),
];

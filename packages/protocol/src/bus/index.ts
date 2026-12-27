/**
 * BusEvent: event nội bộ giữa service qua EventBus (Redis Streams, stream `bus:activity`).
 * Tên `entity.pastTense`. Mã hoá JSON (không phải MessagePack) để service Go/Python đọc dễ.
 * Mỗi entry trong stream có hai field: `type` (để lọc nhanh) và `payload` (JSON của cả BusEvent).
 * Spec: spec/04-realtime.md §13, spec/03-architecture.md.
 */
import { z } from "zod";
import {
  BUILD_SOURCES,
  COLLAB_DOC_KINDS,
  COMMENT_TARGETS,
  EGRESS_OUTCOMES,
  FILE_SOURCES,
  FOCUS_END_REASONS,
  FOLLOW_TARGETS,
  ITEM_KINDS,
  JOIN_REQUEST_STATES,
  NOTIFICATION_KINDS,
  POST_KINDS,
  QUEST_SCOPES,
  REACTION_TARGETS,
  RECORDING_END_REASONS,
  REWARD_REASONS,
  VOTE_STATES,
  ZONE_ENTRY_KINDS,
} from "#src/enums.ts";
import {
  ChatChannel,
  ChatMentions,
  Currency,
  Dir,
  EpochMs,
  Id,
  LedgerReason,
  Look,
  MapKey,
  MeetupRsvpCounts,
  PushDeliveryId,
  Rhythm,
  Role,
  StaticKey,
  Tile,
  WalletOwner,
  ZoneMode,
  ZonePrivacy,
} from "#src/primitives.ts";
import { named } from "#src/registry.ts";

/** Hằng số: tên Redis Stream chứa mọi BusEvent (`bus:activity`). Mỗi consumer group đọc theo app (`worker`, `world`). */
export const BUS_STREAM = "bus:activity";
/** Hằng số: phiên bản envelope của BusEvent (trường `v`). Tăng cho type nào có thay đổi phá vỡ tương thích. */
export const BUS_EVENT_VERSION = 1;
export const CHAT_SENT_EVENT_VERSION = 2;

/** Hằng số: các app được phát BusEvent (nguồn phát): `api`, `world`, `collab`, `worker`. */
export const BUS_PRODUCERS = ["api", "world", "collab", "worker"] as const;

type BusProducer = (typeof BUS_PRODUCERS)[number];

/** Một dòng trong {@link busEventDefs}: `type`, tên schema (`id`), nguồn phát (`producer`), mô tả và schema zod. */
export type BusEventDef = {
  type: string;
  id: string;
  producer: BusProducer | readonly [BusProducer, BusProducer, ...BusProducer[]];
  summary: string;
  schema: z.ZodObject;
};
/** Bảng mọi BusEvent đã khai báo bằng `defineBusEvent`. Generator contracts (AsyncAPI) và test đọc bảng này. */
export const busEventDefs: BusEventDef[] = [];

function busEventId(type: string) {
  return `${type
    .split(/[._]/)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("")}BusEvent`;
}

function defineBusEvent<const T extends string, S extends z.ZodRawShape>(
  type: T,
  producer: BusEventDef["producer"],
  summary: string,
  data: S,
  version = BUS_EVENT_VERSION,
) {
  const schema = z.object({
    /** UUIDv7; dùng làm idempotencyKey gốc khi worker cộng thưởng. */
    busEventId: Id,
    type: z.literal(type),
    v: z.literal(version),
    /** Lúc xảy ra, epoch ms. */
    t: EpochMs,
    spaceId: Id.nullable(),
    data: z.object(data),
  });
  const id = busEventId(type);
  named(id, schema, summary);
  busEventDefs.push({ type, id, producer, summary, schema: schema as unknown as z.ZodObject });
  return schema;
}

// ---------- world ----------
/**
 * `zone.entered`: avatar vào zone (mở một ZoneVisit).
 * Nguồn phát: world. Người nhận: worker (tụ họp, điểm danh sự kiện).
 */
export const ZoneEnteredEvent = defineBusEvent(
  "zone.entered",
  "world",
  "Avatar vào zone (mở một ZoneVisit).",
  {
    zoneVisitId: Id,
    zoneId: Id,
    userId: Id,
    via: z.enum(ZONE_ENTRY_KINDS),
  },
);
/**
 * `zone.left`: avatar ra khỏi zone (đóng ZoneVisit); nguồn dữ liệu cho tụ họp và điểm danh.
 * Nguồn phát: world. Người nhận: worker.
 */
export const ZoneLeftEvent = defineBusEvent(
  "zone.left",
  "world",
  "Avatar ra khỏi zone (đóng ZoneVisit). Nguồn cho tụ họp, điểm danh.",
  {
    zoneVisitId: Id,
    zoneId: Id,
    userId: Id,
    enteredAt: EpochMs,
    leftAt: EpochMs,
  },
);
/**
 * `focus.started`: phiên tập trung bắt đầu.
 * Nguồn phát: world. Người nhận: worker (vườn, chuỗi, nhiệm vụ).
 */
export const FocusStartedEvent = defineBusEvent("focus.started", "world", "Phiên tập trung bắt đầu.", {
  focusSessionId: Id,
  userId: Id,
  rhythm: Rhythm,
  zoneId: Id.nullable(),
});
export const FocusCheckRequestedEvent = defineBusEvent(
  "focus.check_requested",
  "world",
  "World hỏi thăm một phiên tập trung; worker ghi thông báo và gửi push.",
  { focusSessionId: Id, userId: Id, checkId: Id, deadline: EpochMs },
);

/**
 * `focus.ended`: phiên tập trung kết thúc; worker tính Xu, cây, chuỗi.
 * Nguồn phát: world. Người nhận: worker.
 */
export const FocusEndedEvent = defineBusEvent(
  "focus.ended",
  "world",
  "Phiên tập trung kết thúc. Worker tính Xu, cây, chuỗi.",
  {
    focusSessionId: Id,
    userId: Id,
    rhythm: Rhythm,
    startedAt: EpochMs,
    endedAt: EpochMs,
    focusedMinutes: z.int().nonnegative(),
    reason: z.enum(FOCUS_END_REASONS),
  },
);
/**
 * `thanks.sent`: một lời cảm ơn được ghi vào `thanks`. Chỉ world phát (cần biết ai cùng zone).
 * Nguồn phát: world. Người nhận: worker (thưởng Xu theo luật và trần ngày).
 */
export const ThanksSentEvent = defineBusEvent(
  "thanks.sent",
  "world",
  "Một lời cảm ơn (world ghi `thanks`).",
  {
    thanksId: Id,
    fromUserId: Id,
    toUserId: Id,
    fileId: Id.nullable(),
    zoneId: Id.nullable(),
  },
);
/**
 * `chat.sent`: a saved ChatMessage without its content.
 * Source: world. Consumer: worker.
 */
export const ChatSentEvent = defineBusEvent(
  "chat.sent",
  "world",
  "A saved ChatMessage without its content.",
  {
    chatMessageId: Id,
    channel: ChatChannel,
    senderId: Id,
    zoneId: Id.nullable(),
    toUserId: Id.nullable(),
    fileIds: z.array(Id).max(5),
    chatImageIds: z.array(Id).max(5),
    length: z.int().nonnegative(),
    mentions: ChatMentions,
    mentionAll: z.boolean(),
  },
  CHAT_SENT_EVENT_VERSION,
);

// ---------- collab ----------
/**
 * `collab.contributed`: một user sửa đổi đáng kể trên bảng trắng/ghi chú (gộp theo lần lưu).
 * Nguồn phát: collab. Người nhận: worker (thưởng, nhiệm vụ).
 */
export const CollabContributedEvent = defineBusEvent(
  "collab.contributed",
  "collab",
  "Một user có sửa đổi đáng kể trên bảng trắng/ghi chú (gộp theo lần lưu).",
  {
    collabDocId: Id,
    kind: z.enum(COLLAB_DOC_KINDS),
    userId: Id,
    zoneId: Id.nullable(),
  },
);

// ---------- api ----------
/**
 * `focus.confirmed`: user trả lời hỏi thăm qua REST (từ thông báo đẩy).
 * Nguồn phát: api. Người nhận: world (áp vào phiên tập trung).
 */
export const FocusConfirmedEvent = defineBusEvent(
  "focus.confirmed",
  "api",
  "User trả lời hỏi thăm qua REST (từ thông báo đẩy); world áp vào phiên.",
  {
    focusSessionId: Id,
    checkId: Id,
    userId: Id,
  },
);
/**
 * `file.added`: file tải lên xong và đã ghi vào `files`.
 * Nguồn phát: api. Người nhận: world (gửi `files:changed`), worker (tiến độ, thông báo).
 */
export const FileAddedEvent = defineBusEvent("file.added", "api", "File tải lên xong và đã ghi `files`.", {
  fileId: Id,
  uploaderId: Id,
  zoneId: Id.nullable(),
  source: z.enum(FILE_SOURCES),
  sizeBytes: z.int().nonnegative(),
});
/**
 * `file.opened`: một user mở hoặc tải một file (ghi `file_opens`).
 * Nguồn phát: api. Người nhận: worker (thưởng người chia sẻ file).
 */
export const FileOpenedEvent = defineBusEvent(
  "file.opened",
  "api",
  "Một user mở/tải một file (ghi `file_opens`).",
  {
    fileId: Id,
    userId: Id,
    uploaderId: Id,
  },
);
/**
 * `file.removed`: file bị xoá mềm.
 * Nguồn phát: api. Người nhận: world (gửi `files:changed`).
 */
export const FileRemovedEvent = defineBusEvent("file.removed", "api", "File bị xoá mềm.", {
  fileId: Id,
  zoneId: Id.nullable(),
  byUserId: Id,
});
/**
 * `file.pinned`: file được ghim lên tường zone.
 * Nguồn phát: api. Người nhận: world (gửi `files:changed`).
 */
export const FilePinnedEvent = defineBusEvent("file.pinned", "api", "File được ghim lên tường zone.", {
  fileId: Id,
  zoneId: Id,
  byUserId: Id,
});
/**
 * `file.unpinned`: file bị bỏ ghim.
 * Nguồn phát: api. Người nhận: world (gửi `files:changed`).
 */
export const FileUnpinnedEvent = defineBusEvent("file.unpinned", "api", "File bị bỏ ghim.", {
  fileId: Id,
  zoneId: Id,
  byUserId: Id,
});
/**
 * `item.purchased`: mua xong một món (bằng quỹ xóm hoặc ví user).
 * Nguồn phát: api. Người nhận: world (gửi `item:placed`).
 */
export const ItemPurchasedEvent = defineBusEvent(
  "item.purchased",
  "api",
  "Mua xong một món (quỹ xóm hoặc ví user).",
  {
    purchaseId: Id,
    itemKey: StaticKey,
    kind: z.enum(ITEM_KINDS),
    buyerId: Id,
    walletOwner: WalletOwner,
    price: z.int().nonnegative(),
    spaceItemId: Id.nullable(),
    userItemId: Id.nullable(),
  },
);
/**
 * `item.moved`: một SpaceItem đổi chỗ.
 * Nguồn phát: api. Người nhận: world (nạp lại va chạm, gửi `item:moved`).
 */
export const ItemMovedEvent = defineBusEvent("item.moved", "api", "SpaceItem đổi chỗ.", {
  spaceItemId: Id,
  tx: Tile,
  ty: Tile,
  dir: Dir,
  zoneId: Id.nullable(),
});
/**
 * `item.removed`: một SpaceItem bị cất hoặc xoá.
 * Nguồn phát: api. Người nhận: world (gửi `item:removed`).
 */
export const ItemRemovedEvent = defineBusEvent("item.removed", "api", "SpaceItem bị cất/xoá.", {
  spaceItemId: Id,
});
/**
 * `item.upgraded`: SpaceItem được nâng cấp (ví dụ kệ tài liệu).
 * Nguồn phát: api. Người nhận: world (gửi `item:state_changed`).
 */
export const ItemUpgradedEvent = defineBusEvent(
  "item.upgraded",
  "api",
  "SpaceItem được nâng cấp (ví dụ kệ tài liệu).",
  {
    spaceItemId: Id,
    level: z.int().min(1).max(3),
  },
);
/**
 * `zone.configured`: Owner/Admin renamed a zone or changed its `zone_access` list.
 * Source: api. Receiver: world (sends `zone:configured`, updates who may enter the zone).
 */
export const ZoneConfiguredEvent = defineBusEvent(
  "zone.configured",
  "api",
  "Owner/Admin renamed a zone or changed its zone_access list.",
  {
    zoneId: Id,
    name: z.string().min(1).max(40),
    privacy: ZonePrivacy,
    mode: ZoneMode,
    accessChanged: z.boolean(),
  },
);
/**
 * `member.joined`: một user trở thành thành viên của xóm.
 * Nguồn phát: api. Người nhận: worker (thông báo).
 */
export const MemberJoinedEvent = defineBusEvent("member.joined", "api", "User thành thành viên space.", {
  userId: Id,
  role: Role,
});
/**
 * `member.updated`: vai trò thành viên đổi.
 * Nguồn phát: api. Người nhận: world (cập nhật quyền của connection đang mở).
 */
export const MemberUpdatedEvent = defineBusEvent("member.updated", "api", "Vai trò thành viên đổi.", {
  userId: Id,
  role: Role,
});
/**
 * `member.left`: user rời xóm, bị mời ra hoặc bị cấm.
 * Nguồn phát: api. Người nhận: world (đóng connection với reason `removed`/`banned`).
 */
export const MemberLeftEvent = defineBusEvent(
  "member.left",
  "api",
  "User rời space, bị mời ra hoặc bị cấm. World đóng connection.",
  {
    userId: Id,
    reason: z.enum(["left", "removed", "banned"]),
  },
);
export const JoinRequestedEvent = defineBusEvent("join.requested", "api", "A new request to join a xóm.", {
  joinRequestId: Id,
  userId: Id,
});
export const JoinResolvedEvent = defineBusEvent(
  "join.resolved",
  "api",
  "A request to join a xóm has ended.",
  {
    joinRequestId: Id,
    userId: Id,
    state: z.enum(JOIN_REQUEST_STATES).exclude(["pending"]),
    resolvedBy: Id.nullable(),
  },
);
/**
 * `space.deleted`: xóm bị xoá.
 * Nguồn phát: api. Người nhận: world (đóng mọi connection với reason `space_deleted`), collab (đóng mọi connection của xóm).
 */
export const SpaceDeletedEvent = defineBusEvent(
  "space.deleted",
  "api",
  "Space bị xoá. World và collab đóng mọi connection.",
  {},
);
/**
 * `look.changed`: user đổi diện mạo.
 * Nguồn phát: api. Người nhận: world (gửi `avatar:look_changed`).
 */
export const LookChangedEvent = defineBusEvent("look.changed", "api", "User đổi diện mạo.", {
  userId: Id,
  look: Look,
});
export const PrivacyChangedEvent = defineBusEvent(
  "privacy.changed",
  "api",
  "A user saved a privacy setting that world applies to a live avatar; world reloads the stored value.",
  {
    userId: Id,
  },
);
export const ChatRemovedEvent = defineBusEvent(
  "chat.removed",
  "api",
  "A ChatMessage was deleted over REST; world sends chat:removed to its recipients.",
  {
    chatMessageId: Id,
    channel: ChatChannel,
    zoneId: Id.nullable(),
    dmUserIds: z.tuple([Id, Id]).nullable(),
  },
);
/**
 * `post.created`: có bài đăng mới.
 * Nguồn phát: api. Người nhận: worker (fan-out bảng tin, thông báo).
 */
export const PostCreatedEvent = defineBusEvent(
  "post.created",
  "api",
  "Bài đăng mới (worker fan-out bảng tin).",
  {
    postId: Id,
    authorId: Id,
    kind: z.enum(POST_KINDS),
  },
);
/**
 * `comment.created`: có bình luận mới (dưới post, meetup hoặc file).
 * Nguồn phát: api. Người nhận: worker (thông báo).
 */
export const CommentCreatedEvent = defineBusEvent("comment.created", "api", "Bình luận mới.", {
  commentId: Id,
  authorId: Id,
  targetKind: z.enum(COMMENT_TARGETS),
  targetId: Id,
});
/**
 * `reaction.added`: một Reaction được thả vào post hoặc comment.
 * Nguồn phát: api. Người nhận: worker (thông báo).
 */
export const ReactionAddedEvent = defineBusEvent("reaction.added", "api", "Thả cảm xúc.", {
  userId: Id,
  targetKind: z.enum(REACTION_TARGETS),
  targetId: Id,
  emoji: z.string().max(16),
});
/**
 * `follow.created`: một user theo dõi user hoặc xóm.
 * Nguồn phát: api. Người nhận: worker (thông báo).
 */
export const FollowCreatedEvent = defineBusEvent("follow.created", "api", "Theo dõi user hoặc space.", {
  followerId: Id,
  targetKind: z.enum(FOLLOW_TARGETS),
  targetId: Id,
});
/**
 * `meetup.created`: tạo sự kiện.
 * Nguồn phát: api. Người nhận: worker (đặt job nhắc 10 phút trước giờ bắt đầu).
 */
export const MeetupCreatedEvent = defineBusEvent(
  "meetup.created",
  "api",
  "Tạo sự kiện (worker đặt job nhắc).",
  {
    meetupId: Id,
    hostId: Id,
    zoneId: Id.nullable(),
    startsAt: EpochMs,
    endsAt: EpochMs,
  },
);
/**
 * `meetup.updated`: sửa giờ hoặc zone của sự kiện.
 * Nguồn phát: api. Người nhận: worker (đặt lại job nhắc).
 */
export const MeetupUpdatedEvent = defineBusEvent(
  "meetup.updated",
  "api",
  "Sửa giờ/zone sự kiện (worker đặt lại job nhắc).",
  {
    meetupId: Id,
    zoneId: Id.nullable(),
    startsAt: EpochMs,
    endsAt: EpochMs,
  },
);
/**
 * `meetup.cancelled`: sự kiện bị huỷ.
 * Nguồn phát: api. Người nhận: worker.
 */
export const MeetupCancelledEvent = defineBusEvent("meetup.cancelled", "api", "Huỷ sự kiện.", {
  meetupId: Id,
});
export const MeetupRsvpChangedEvent = defineBusEvent(
  "meetup.rsvp_changed",
  "api",
  "A meetup RSVP was saved with updated answer counts.",
  {
    meetupId: Id,
    counts: MeetupRsvpCounts,
  },
);
/**
 * `vote.opened`: mở bình chọn mua món lớn từ quỹ.
 * Nguồn phát: api. Người nhận: worker (thông báo).
 */
export const VoteOpenedEvent = defineBusEvent("vote.opened", "api", "Mở bình chọn mua món lớn từ quỹ.", {
  voteId: Id,
  itemKey: StaticKey,
  price: z.int().nonnegative(),
  createdBy: Id,
  closesAt: EpochMs,
});
/**
 * `vote.closed`: bình chọn kết thúc (đạt, bác, hết hạn hoặc huỷ).
 * Nguồn phát: api. Người nhận: worker (thông báo).
 */
export const VoteClosedEvent = defineBusEvent("vote.closed", "api", "Bình chọn kết thúc.", {
  voteId: Id,
  state: z.enum(VOTE_STATES),
  purchaseId: Id.nullable(),
});

// ---------- worker ----------
/**
 * `gathering.ended`: một tụ họp (≥ 3 người cùng zone ≥ 30 phút) kết thúc.
 * Nguồn phát: worker. Người nhận: worker.
 */
export const GatheringEndedEvent = defineBusEvent(
  "gathering.ended",
  "worker",
  "Một tụ họp (≥ 3 người cùng zone ≥ 30 phút) kết thúc.",
  {
    gatheringId: Id,
    zoneId: Id,
    memberIds: z.array(Id),
    startedAt: EpochMs,
    endedAt: EpochMs,
  },
);
/**
 * `meetup.started`: sự kiện tới giờ bắt đầu (do job kích hoạt).
 * Nguồn phát: worker. Người nhận: world (gửi `meetup:started`).
 */
export const MeetupStartedEvent = defineBusEvent(
  "meetup.started",
  "worker",
  "Sự kiện tới giờ bắt đầu (job).",
  {
    meetupId: Id,
    zoneId: Id.nullable(),
  },
);
/**
 * `meetup.ended`: sự kiện hết giờ; worker tính điểm danh và thưởng người tổ chức.
 * Nguồn phát: worker. Người nhận: world (gửi `meetup:ended`), worker.
 */
export const MeetupEndedEvent = defineBusEvent(
  "meetup.ended",
  "worker",
  "Sự kiện hết giờ; worker tính điểm danh và thưởng host.",
  {
    meetupId: Id,
    hostId: Id,
    zoneId: Id.nullable(),
    startsAt: EpochMs,
    endsAt: EpochMs,
  },
);
/**
 * `meetup.reminded`: job nhắc 10 phút trước giờ bắt đầu đã chạy.
 * Nguồn phát: worker. Người nhận: world (gửi `meetup:starting` cho `userIds`).
 */
export const MeetupRemindedEvent = defineBusEvent(
  "meetup.reminded",
  "worker",
  "Job nhắc 10 phút trước đã chạy; world gửi meetup:starting.",
  {
    meetupId: Id,
    startsAt: EpochMs.optional(),
    userIds: z.array(Id),
  },
);
/**
 * `reward.granted`: worker đã ghi thưởng (sổ cái + 20% vào quỹ xóm).
 * Nguồn phát: worker. Người nhận: worker (nhiệm vụ, thông báo `reward_granted`).
 */
export const RewardGrantedEvent = defineBusEvent(
  "reward.granted",
  "worker",
  "Worker đã ghi thưởng (ledger + 20% vào quỹ).",
  {
    userId: Id,
    reason: z.enum(REWARD_REASONS),
    coins: z.int().nonnegative(),
    xp: z.int().nonnegative(),
    fundCoins: z.int().nonnegative(),
    sourceBusEventId: Id,
  },
);
/**
 * `wallet.changed`: số dư ví đổi (api phát khi mua hoặc góp quỹ, worker phát khi thưởng).
 * Nguồn phát: worker và api. Người nhận: world (gửi `wallet:changed`).
 */
export const WalletChangedEvent = defineBusEvent(
  "wallet.changed",
  ["api", "worker"],
  "Số dư ví đổi (api hoặc worker phát); world gửi wallet:changed.",
  {
    owner: WalletOwner,
    ownerId: Id,
    currency: Currency,
    balance: z.int(),
    delta: z.int(),
    reason: LedgerReason,
    ledgerEntryId: Id,
  },
);
/**
 * `quest.progressed`: tiến độ nhiệm vụ hoặc công trình đổi.
 * Nguồn phát: worker. Người nhận: world (gửi `quest:progressed`).
 */
export const QuestProgressedEvent = defineBusEvent(
  "quest.progressed",
  "worker",
  "Tiến độ nhiệm vụ/công trình đổi.",
  {
    questId: Id,
    scope: z.enum(QUEST_SCOPES),
    progress: z.record(z.string(), z.number()),
    target: z.record(z.string(), z.number()),
    completed: z.boolean(),
  },
);
/**
 * `build.contributed`: góp Xu cho công trình (sổ cái đã ghi).
 * Nguồn phát: api. Người nhận: worker (cộng vào tiến độ mục `coins`).
 */
export const BuildContributedEvent = defineBusEvent(
  "build.contributed",
  "api",
  "Góp Xu cho công trình (ledger đã ghi). Worker cộng vào tiến độ mục `coins`.",
  {
    questId: Id,
    userId: Id,
    source: z.enum(BUILD_SOURCES),
    amount: z.int().positive(),
    ledgerEntryId: Id,
  },
);
/**
 * `area.unlocked`: một khu mở khoá (công trình hoàn tất, worker đã ghi `space_areas`).
 * Nguồn phát: worker. Người nhận: world (nạp lại va chạm, gửi `area:unlocked`).
 */
export const AreaUnlockedEvent = defineBusEvent(
  "area.unlocked",
  "worker",
  "Area mở khoá (công trình hoàn tất).",
  {
    areaKey: MapKey,
    questId: Id.nullable(),
  },
);
/**
 * `space.level_changed`: cấp xóm tăng.
 * Nguồn phát: worker. Người nhận: world (gửi `space:level_changed`).
 */
export const SpaceLevelChangedEvent = defineBusEvent("space.level_changed", "worker", "Cấp xóm tăng.", {
  spaceLevel: z.int().min(1).max(4),
});
/**
 * `notification.created`: đã ghi một Notification.
 * Nguồn phát: worker. Người nhận: world (gửi `notification:created`), Notifier (push/email).
 */
export const NotificationCreatedEvent = defineBusEvent(
  "notification.created",
  "worker",
  "Đã ghi một Notification; world đẩy notification:created, Notifier gửi push/email.",
  {
    notificationId: Id,
    userId: Id,
    kind: z.enum(NOTIFICATION_KINDS),
    data: z.record(z.string(), z.unknown()),
  },
);
export const NotificationPushRequestedEvent = defineBusEvent(
  "notification.push_requested",
  "worker",
  "Push-only dispatch for a recipient who has push enabled and in-app notifications disabled.",
  {
    pushDeliveryId: PushDeliveryId,
    userId: Id,
    kind: z.enum(NOTIFICATION_KINDS),
    data: z.record(z.string(), z.unknown()),
  },
);

/**
 * Union phân biệt theo `type` của mọi BusEvent trên stream `bus:activity`.
 * Envelope: `{ busEventId, type, v, t, spaceId | null, data }`. Mã hoá JSON (không MessagePack). Spec/04 §13.
 */
export const RecordingStartedEvent = defineBusEvent(
  "recording.started",
  "world",
  "Everyone in the zone agreed and the recorder started recording.",
  { recordingId: Id, zoneId: Id, spaceItemId: Id, startedBy: Id },
);
export const RecordingStoppedEvent = defineBusEvent(
  "recording.stopped",
  "world",
  "A running recording stopped; the egress keeps uploading until egress_ended. time_limit is the two-hour stop by World; limit_reached means LiveKit ended it early with a playable MP4.",
  { recordingId: Id, zoneId: Id, reason: z.enum(RECORDING_END_REASONS), byUserId: Id.nullable() },
);
export const RecordingEgressEndedEvent = defineBusEvent(
  "recording.egress_ended",
  "api",
  "LiveKit reported that the recording's egress finished or failed (webhook egress_ended). limit_reached is a playable MP4 after LIMIT_REACHED; complete and limit_reached carry the size and duration.",
  {
    recordingId: Id,
    egressId: z.string().min(1),
    outcome: z.enum(EGRESS_OUTCOMES),
    sizeBytes: z.int().nonnegative().nullable(),
    durationMs: z.int().nonnegative().nullable(),
  },
);

export const RadioPlaylistChangedEvent = defineBusEvent(
  "radio.playlist_changed",
  "api",
  "The order of verified private radio tracks changed.",
  { playlistRevision: z.string().regex(/^[a-f0-9]{32}$/) },
);

export const BusEvent = named(
  "BusEvent",
  z.discriminatedUnion("type", [
    ZoneEnteredEvent,
    ZoneLeftEvent,
    FocusStartedEvent,
    FocusCheckRequestedEvent,
    FocusEndedEvent,
    ThanksSentEvent,
    ChatSentEvent,
    CollabContributedEvent,
    FocusConfirmedEvent,
    FileAddedEvent,
    RadioPlaylistChangedEvent,
    FileOpenedEvent,
    FileRemovedEvent,
    FilePinnedEvent,
    FileUnpinnedEvent,
    ItemPurchasedEvent,
    ItemMovedEvent,
    ItemRemovedEvent,
    ItemUpgradedEvent,
    ZoneConfiguredEvent,
    MemberJoinedEvent,
    MemberUpdatedEvent,
    MemberLeftEvent,
    JoinRequestedEvent,
    JoinResolvedEvent,
    SpaceDeletedEvent,
    LookChangedEvent,
    PrivacyChangedEvent,
    ChatRemovedEvent,
    PostCreatedEvent,
    CommentCreatedEvent,
    ReactionAddedEvent,
    FollowCreatedEvent,
    MeetupCreatedEvent,
    MeetupUpdatedEvent,
    MeetupCancelledEvent,
    MeetupRsvpChangedEvent,
    VoteOpenedEvent,
    VoteClosedEvent,
    GatheringEndedEvent,
    MeetupStartedEvent,
    MeetupEndedEvent,
    MeetupRemindedEvent,
    RewardGrantedEvent,
    WalletChangedEvent,
    QuestProgressedEvent,
    BuildContributedEvent,
    AreaUnlockedEvent,
    SpaceLevelChangedEvent,
    NotificationCreatedEvent,
    RecordingStartedEvent,
    RecordingStoppedEvent,
    RecordingEgressEndedEvent,
    NotificationPushRequestedEvent,
  ]),
  "Mọi BusEvent trên stream bus:activity.",
);
/** Kiểu TypeScript của {@link BusEvent}. */
export type BusEvent = z.infer<typeof BusEvent>;
/** Các giá trị `type` hợp lệ của BusEvent, ví dụ `"focus.ended"`. */
export type BusEventType = BusEvent["type"];

/** Chuyển một BusEvent thành field của entry Redis Stream (`XADD bus:activity * type <type> payload <json>`); validate trước khi mã hoá. Bên phát dùng. */
export function toStreamFields(event: BusEvent): { type: string; payload: string } {
  return { type: event.type, payload: JSON.stringify(BusEvent.parse(event)) };
}

/** Đọc field `payload` của entry Redis Stream và kiểm tra thành BusEvent. Consumer (world, worker) dùng. */
export function parseStreamFields(fields: { payload: string }): BusEvent {
  return BusEvent.parse(JSON.parse(fields.payload));
}

/**
 * BusEvent: event nội bộ giữa service qua EventBus (Redis Streams, stream `bus:activity`).
 * Tên `entity.pastTense`. Mã hoá JSON (không phải MessagePack) để service Go/Python đọc dễ.
 * Mỗi entry trong stream có hai field: `type` (để lọc nhanh) và `payload` (JSON của cả BusEvent).
 * Spec: spec/04-realtime.md §13, spec/03-architecture.md.
 */
import { z } from "zod";
import {
  ChatChannel,
  Currency,
  Dir,
  EpochMs,
  Id,
  LedgerReason,
  Look,
  MapKey,
  named,
  Rhythm,
  Role,
  StaticKey,
  Tile,
  WalletOwner,
  ZoneMode,
  ZonePrivacy,
} from "../common.ts";
import {
  BUILD_SOURCES,
  COLLAB_DOC_KINDS,
  COMMENT_TARGETS,
  FILE_SOURCES,
  FOCUS_END_REASONS,
  FOLLOW_TARGETS,
  ITEM_KINDS,
  NOTIFICATION_KINDS,
  POST_KINDS,
  QUEST_SCOPES,
  REACTION_TARGETS,
  REWARD_REASONS,
  VOTE_STATES,
  ZONE_ENTRY_KINDS,
} from "../enums.ts";

export const BUS_STREAM = "bus:activity";
/** Phiên bản envelope BusEvent. */
export const BUS_EVENT_VERSION = 1;

export const BUS_PRODUCERS = ["api", "gateway", "collab", "worker"] as const;

export type BusEventDef = {
  type: string;
  id: string;
  producer: (typeof BUS_PRODUCERS)[number];
  summary: string;
  schema: z.ZodObject;
};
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
) {
  const schema = z.object({
    /** UUIDv7; dùng làm idempotencyKey gốc khi worker cộng thưởng. */
    busEventId: Id,
    type: z.literal(type),
    v: z.literal(BUS_EVENT_VERSION),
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

// ---------- gateway ----------
export const ZoneEnteredEvent = defineBusEvent(
  "zone.entered",
  "gateway",
  "Avatar vào zone (mở một ZoneVisit).",
  {
    zoneVisitId: Id,
    zoneId: Id,
    userId: Id,
    via: z.enum(ZONE_ENTRY_KINDS),
  },
);
export const ZoneLeftEvent = defineBusEvent(
  "zone.left",
  "gateway",
  "Avatar ra khỏi zone (đóng ZoneVisit). Nguồn cho tụ họp, điểm danh.",
  {
    zoneVisitId: Id,
    zoneId: Id,
    userId: Id,
    enteredAt: EpochMs,
    leftAt: EpochMs,
  },
);
export const FocusStartedEvent = defineBusEvent("focus.started", "gateway", "Phiên tập trung bắt đầu.", {
  focusSessionId: Id,
  userId: Id,
  rhythm: Rhythm,
  zoneId: Id.nullable(),
});
export const FocusEndedEvent = defineBusEvent(
  "focus.ended",
  "gateway",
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
export const ThanksSentEvent = defineBusEvent(
  "thanks.sent",
  "gateway",
  "Một lời cảm ơn (gateway ghi `thanks`).",
  {
    thanksId: Id,
    fromUserId: Id,
    toUserId: Id,
    fileId: Id.nullable(),
    zoneId: Id.nullable(),
  },
);
export const ChatSentEvent = defineBusEvent(
  "chat.sent",
  "gateway",
  "Một ChatMessage đã lưu. Không kèm nội dung (đề xuất), chỉ số ký tự.",
  {
    chatMessageId: Id,
    channel: ChatChannel,
    senderId: Id,
    zoneId: Id.nullable(),
    toUserId: Id.nullable(),
    fileId: Id.nullable(),
    length: z.int().nonnegative(),
  },
);

// ---------- collab ----------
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
export const FocusConfirmedEvent = defineBusEvent(
  "focus.confirmed",
  "api",
  "User trả lời hỏi thăm qua REST (từ thông báo đẩy); gateway áp vào phiên.",
  {
    focusSessionId: Id,
    checkId: Id,
    userId: Id,
  },
);
export const FileAddedEvent = defineBusEvent("file.added", "api", "File tải lên xong và đã ghi `files`.", {
  fileId: Id,
  uploaderId: Id,
  zoneId: Id.nullable(),
  source: z.enum(FILE_SOURCES),
  sizeBytes: z.int().nonnegative(),
});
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
export const FileRemovedEvent = defineBusEvent("file.removed", "api", "File bị xoá mềm.", {
  fileId: Id,
  zoneId: Id.nullable(),
  byUserId: Id,
});
export const FilePinnedEvent = defineBusEvent("file.pinned", "api", "File được ghim lên tường zone.", {
  fileId: Id,
  zoneId: Id,
  byUserId: Id,
});
export const FileUnpinnedEvent = defineBusEvent("file.unpinned", "api", "File bị bỏ ghim.", {
  fileId: Id,
  zoneId: Id,
  byUserId: Id,
});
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
export const ItemMovedEvent = defineBusEvent("item.moved", "api", "SpaceItem đổi chỗ.", {
  spaceItemId: Id,
  tx: Tile,
  ty: Tile,
  dir: Dir,
  zoneId: Id.nullable(),
});
export const ItemRemovedEvent = defineBusEvent("item.removed", "api", "SpaceItem bị cất/xoá.", {
  spaceItemId: Id,
});
export const ItemUpgradedEvent = defineBusEvent(
  "item.upgraded",
  "api",
  "SpaceItem được nâng cấp (ví dụ kệ tài liệu).",
  {
    spaceItemId: Id,
    level: z.int().min(1).max(3),
  },
);
export const ZoneConfiguredEvent = defineBusEvent(
  "zone.configured",
  "api",
  "Owner/Admin đổi tên, privacy, mode hoặc danh sách zone_access.",
  {
    zoneId: Id,
    name: z.string().min(1).max(40),
    privacy: ZonePrivacy,
    mode: ZoneMode,
    accessChanged: z.boolean(),
  },
);
export const MemberJoinedEvent = defineBusEvent("member.joined", "api", "User thành thành viên space.", {
  userId: Id,
  role: Role,
});
export const MemberUpdatedEvent = defineBusEvent("member.updated", "api", "Vai trò thành viên đổi.", {
  userId: Id,
  role: Role,
});
export const MemberLeftEvent = defineBusEvent(
  "member.left",
  "api",
  "User rời space, bị mời ra hoặc bị cấm. Gateway đóng connection.",
  {
    userId: Id,
    reason: z.enum(["left", "removed", "banned"]),
  },
);
export const SpaceDeletedEvent = defineBusEvent(
  "space.deleted",
  "api",
  "Space bị xoá. Gateway đóng mọi connection.",
  {},
);
export const LookChangedEvent = defineBusEvent("look.changed", "api", "User đổi diện mạo.", {
  userId: Id,
  look: Look,
});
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
export const CommentCreatedEvent = defineBusEvent("comment.created", "api", "Bình luận mới.", {
  commentId: Id,
  authorId: Id,
  targetKind: z.enum(COMMENT_TARGETS),
  targetId: Id,
});
export const ReactionAddedEvent = defineBusEvent("reaction.added", "api", "Thả cảm xúc.", {
  userId: Id,
  targetKind: z.enum(REACTION_TARGETS),
  targetId: Id,
  emoji: z.string().max(16),
});
export const FollowCreatedEvent = defineBusEvent("follow.created", "api", "Theo dõi user hoặc space.", {
  followerId: Id,
  targetKind: z.enum(FOLLOW_TARGETS),
  targetId: Id,
});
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
export const MeetupCancelledEvent = defineBusEvent("meetup.cancelled", "api", "Huỷ sự kiện.", {
  meetupId: Id,
});
export const VoteOpenedEvent = defineBusEvent("vote.opened", "api", "Mở bình chọn mua món lớn từ quỹ.", {
  voteId: Id,
  itemKey: StaticKey,
  price: z.int().nonnegative(),
  createdBy: Id,
  closesAt: EpochMs,
});
export const VoteClosedEvent = defineBusEvent("vote.closed", "api", "Bình chọn kết thúc.", {
  voteId: Id,
  state: z.enum(VOTE_STATES),
  purchaseId: Id.nullable(),
});

// ---------- worker ----------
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
export const MeetupStartedEvent = defineBusEvent(
  "meetup.started",
  "worker",
  "Sự kiện tới giờ bắt đầu (job).",
  {
    meetupId: Id,
    zoneId: Id.nullable(),
  },
);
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
export const MeetupRemindedEvent = defineBusEvent(
  "meetup.reminded",
  "worker",
  "Job nhắc 10 phút trước đã chạy; gateway gửi meetup:starting.",
  {
    meetupId: Id,
    userIds: z.array(Id),
  },
);
export const RewardGrantedEvent = defineBusEvent(
  "reward.granted",
  "worker",
  "Worker đã ghi thưởng (ledger + 20% vào quỹ).",
  {
    userId: Id,
    reason: z.enum(REWARD_REASONS),
    xu: z.int().nonnegative(),
    xp: z.int().nonnegative(),
    fundXu: z.int().nonnegative(),
    sourceBusEventId: Id,
  },
);
export const WalletChangedEvent = defineBusEvent(
  "wallet.changed",
  "worker",
  "Số dư ví đổi (api hoặc worker phát); gateway gửi wallet:changed.",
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
export const BuildContributedEvent = defineBusEvent(
  "build.contributed",
  "api",
  "Góp Xu cho công trình (ledger đã ghi). Worker cộng vào tiến độ mục `xu`.",
  {
    questId: Id,
    userId: Id,
    source: z.enum(BUILD_SOURCES),
    amount: z.int().positive(),
    ledgerEntryId: Id,
  },
);
export const AreaUnlockedEvent = defineBusEvent(
  "area.unlocked",
  "worker",
  "Area mở khoá (công trình hoàn tất).",
  {
    areaKey: MapKey,
    questId: Id.nullable(),
  },
);
export const SpaceLevelChangedEvent = defineBusEvent("space.level_changed", "worker", "Cấp xóm tăng.", {
  spaceLevel: z.int().min(1).max(4),
});
export const NotificationCreatedEvent = defineBusEvent(
  "notification.created",
  "worker",
  "Đã ghi một Notification; gateway đẩy notification:created, Notifier gửi push/email.",
  {
    notificationId: Id,
    userId: Id,
    kind: z.enum(NOTIFICATION_KINDS),
    data: z.record(z.string(), z.unknown()),
  },
);

export const BusEvent = named(
  "BusEvent",
  z.discriminatedUnion("type", [
    ZoneEnteredEvent,
    ZoneLeftEvent,
    FocusStartedEvent,
    FocusEndedEvent,
    ThanksSentEvent,
    ChatSentEvent,
    CollabContributedEvent,
    FocusConfirmedEvent,
    FileAddedEvent,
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
    SpaceDeletedEvent,
    LookChangedEvent,
    PostCreatedEvent,
    CommentCreatedEvent,
    ReactionAddedEvent,
    FollowCreatedEvent,
    MeetupCreatedEvent,
    MeetupUpdatedEvent,
    MeetupCancelledEvent,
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
  ]),
  "Mọi BusEvent trên stream bus:activity.",
);
export type BusEvent = z.infer<typeof BusEvent>;
export type BusEventType = BusEvent["type"];

/** Chuyển BusEvent thành field của entry Redis Stream (XADD bus:activity * type <type> payload <json>). */
export function toStreamFields(event: BusEvent): { type: string; payload: string } {
  return { type: event.type, payload: JSON.stringify(BusEvent.parse(event)) };
}

export function parseStreamFields(fields: { payload: string }): BusEvent {
  return BusEvent.parse(JSON.parse(fields.payload));
}

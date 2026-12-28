/** Space, thành viên, lời mời, zone, area, công trình, nhiệm vụ, catalog, đồ vật, mua, bình chọn, ví, sổ quỹ. */
import { z } from "zod";
import {
  AREA_STATES,
  BUILD_SOURCES,
  JOIN_POLICIES,
  JOIN_REQUEST_STATES,
  QUEST_KINDS,
  QUEST_SCOPES,
  QUEST_STATES,
  SPACE_VISIBILITIES,
  VOTE_STATES,
} from "#src/enums.ts";
import {
  Currency,
  CursorQuery,
  Dir,
  Id,
  IsoDateTime,
  ItemFunction,
  ItemKind,
  LedgerReason,
  Look,
  MapKey,
  PhotoKey,
  page,
  Role,
  Slug,
  SpaceItem,
  StaticKey,
  Tile,
  TimeZone,
  Url,
  UserSummary,
  WalletOwner,
  ZoneMode,
  ZonePrivacy,
} from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { defineEndpoint } from "./define.ts";
import {
  MemberSettings,
  PhotoUploadRequest,
  PhotoUploadResponse,
  UpdateMemberSettingsRequest,
} from "./users.ts";

const SpaceParams = z.object({ spaceId: Id });
const Visibility = z.enum(SPACE_VISIBILITIES);
const SpaceName = z.string().trim().min(2).max(60);

export const JoinPolicy = named("JoinPolicy", z.enum(JOIN_POLICIES));
export type JoinPolicy = z.output<typeof JoinPolicy>;

/**
 * Mẫu xóm (template) để chọn khi tạo xóm: tên, mô tả, ảnh xem trước và số thành viên tối đa.
 * Khoá `templateKey` là khoá tĩnh, ví dụ `team_office`.
 */
export const Template = named(
  "Template",
  z.object({
    templateKey: StaticKey,
    name: z.string(),
    description: z.string(),
    previewKey: z.string(),
    maxMembers: z.int().positive(),
  }),
);
/** Kiểu của {@link Template}. */
export type Template = z.output<typeof Template>;

/**
 * Một xóm (space): thông tin chung, cấp xóm, sao xóm, số thành viên, số người đang online và vai trò của người xem.
 * Trả về từ `GET /spaces`, `GET /spaces/:spaceId` và `GET /me/spaces`.
 */
export const Space = named(
  "Space",
  z.object({
    spaceId: Id,
    name: SpaceName,
    slug: Slug.nullable(),
    description: z.string().max(500),
    templateKey: StaticKey,
    visibility: Visibility,
    joinPolicy: JoinPolicy.optional(),
    timezone: TimeZone.optional(),
    photoKey: PhotoKey.nullable(),
    spaceLevel: z.int().min(1).max(4),
    /** Sao xóm 1–5. */
    stars: z.object({
      utility: z.int().nonnegative(),
      scenery: z.int().nonnegative(),
      total: z.number().min(1).max(5),
    }),
    memberCount: z.int().nonnegative(),
    onlineCount: z.int().nonnegative(),
    /** Vai trò của người xem, null nếu không phải thành viên. */
    myRole: Role.nullable(),
    createdAt: IsoDateTime,
  }),
);
/** Kiểu của {@link Space}. */
export type Space = z.output<typeof Space>;
/** Body của `POST /spaces`: tạo xóm mới từ một mẫu; mặc định `private`. */
export const CreateSpaceRequest = named(
  "CreateSpaceRequest",
  z.object({
    name: SpaceName,
    templateKey: StaticKey,
    visibility: Visibility.default("private"),
    description: z.string().max(500).default(""),
  }),
);
/** Kiểu của {@link CreateSpaceRequest}. */
export type CreateSpaceRequest = z.input<typeof CreateSpaceRequest>;
/** Body của `PATCH /spaces/:spaceId`: sửa từng phần thông tin xóm (owner/admin). */
export const UpdateSpaceRequest = named(
  "UpdateSpaceRequest",
  z
    .object({
      name: SpaceName,
      description: z.string().max(500),
      visibility: Visibility,
      joinPolicy: JoinPolicy,
      timezone: TimeZone,
      slug: Slug.nullable(),
      photoKey: PhotoKey.nullable(),
    })
    .partial(),
);
/** Kiểu của {@link UpdateSpaceRequest}. */
export type UpdateSpaceRequest = z.input<typeof UpdateSpaceRequest>;

/**
 * Một zone (phòng trên bản đồ) của xóm: tên do xóm đặt, riêng tư, chế độ.
 * Nằm trong {@link World} và trả về từ `GET /spaces/:spaceId/zones`.
 */
export const Zone = named(
  "Zone",
  z.object({
    zoneId: Id,
    mapKey: MapKey,
    /** Tên do space đặt; chỉ Owner/Admin đổi. Không đổi theo sự kiện. */
    name: z.string().trim().min(1).max(40),
    privacy: ZonePrivacy,
    mode: ZoneMode,
    /** Số người trong zone_access (chỉ có nghĩa khi private). */
    accessCount: z.int().nonnegative(),
  }),
);
/** Kiểu của {@link Zone}. */
export type Zone = z.output<typeof Zone>;
/** Body renaming a zone (owner/admin). */
export const UpdateZoneRequest = named(
  "UpdateZoneRequest",
  z.object({ name: z.string().trim().min(1).max(40) }),
);
/** Kiểu của {@link UpdateZoneRequest}. */
export type UpdateZoneRequest = z.input<typeof UpdateZoneRequest>;
/** Danh sách user được vào một zone riêng tư (bảng zone_access), tối đa 500 người. */
export const ZoneAccess = named("ZoneAccess", z.object({ userIds: z.array(Id).max(500) }));
/** Kiểu của {@link ZoneAccess}. */
export type ZoneAccess = z.input<typeof ZoneAccess>;

/** Dữ liệu tĩnh hoặc ít đổi của xóm để client tải bản đồ trước khi mở WebSocket: URL bản đồ Tiled, zone, area, đồ vật và số ô đặt đồ. */
export const World = named(
  "World",
  z.object({
    spaceId: Id,
    templateKey: StaticKey,
    /** URL file Tiled JSON (tĩnh, có cache). */
    mapUrl: Url,
    zones: z.array(Zone),
    areas: z.array(
      z.object({ areaKey: MapKey, state: z.enum(AREA_STATES), unlockedAt: IsoDateTime.nullable() }),
    ),
    spaceItems: z.array(SpaceItem),
    /** Số ô đặt đồ theo cấp xóm và số đã dùng. */
    slots: z.object({ used: z.int().nonnegative(), max: z.int().nonnegative() }),
  }),
  "Dữ liệu tĩnh/ít đổi để tải bản đồ trước khi mở WebSocket.",
);
/** Kiểu của {@link World}. */
export type World = z.output<typeof World>;

/**
 * Một thành viên của xóm: user, vai trò, ngày vào và lần cuối online.
 * Trả về từ `GET /spaces/:spaceId/members`.
 */
export const Member = named(
  "Member",
  z.object({ user: UserSummary, role: Role, joinedAt: IsoDateTime, lastSeenAt: IsoDateTime.nullable() }),
);
/** Kiểu của {@link Member}. */
export type Member = z.output<typeof Member>;

export const JoinRequestState = named("JoinRequestState", z.enum(JOIN_REQUEST_STATES));
export type JoinRequestState = z.output<typeof JoinRequestState>;
export const JoinRequest = named(
  "JoinRequest",
  z.object({
    joinRequestId: Id,
    spaceId: Id,
    user: UserSummary,
    state: JoinRequestState,
    createdAt: IsoDateTime,
    resolvedAt: IsoDateTime.nullable(),
    resolvedBy: Id.nullable(),
  }),
);
export type JoinRequest = z.output<typeof JoinRequest>;
export const ResolveJoinRequestRequest = named(
  "ResolveJoinRequestRequest",
  z.strictObject({
    decision: JoinRequestState.extract(["approved", "rejected"]),
  }),
);
export type ResolveJoinRequestRequest = z.input<typeof ResolveJoinRequestRequest>;
/** Body đổi vai trò của một thành viên (không đổi được thành `owner`; chuyển chủ dùng {@link TransferOwnershipRequest}). */
export const UpdateMemberRequest = named("UpdateMemberRequest", z.object({ role: Role.exclude(["owner"]) }));
/** Kiểu của {@link UpdateMemberRequest}. */
export type UpdateMemberRequest = z.input<typeof UpdateMemberRequest>;
/** Body chuyển quyền `owner` của xóm cho một thành viên khác (`userId`). */
export const TransferOwnershipRequest = named("TransferOwnershipRequest", z.object({ userId: Id }));
/** Kiểu của {@link TransferOwnershipRequest}. */
export type TransferOwnershipRequest = z.input<typeof TransferOwnershipRequest>;

/**
 * Lời mời vào xóm: mã, link, vai trò được cấp, số lượt dùng và hạn.
 * Trả về từ `POST/GET /spaces/:spaceId/invites` (owner/admin).
 */
export const Invite = named(
  "Invite",
  z.object({
    inviteId: Id,
    code: z.string().min(6).max(32),
    url: Url,
    role: Role.exclude(["owner"]),
    maxUses: z.int().positive().nullable(),
    useCount: z.int().nonnegative(),
    expiresAt: IsoDateTime.nullable(),
    createdBy: UserSummary,
    createdAt: IsoDateTime,
  }),
);
/** Kiểu của {@link Invite}. */
export type Invite = z.output<typeof Invite>;
/** Body tạo lời mời: vai trò (mặc định `member`), số lượt tối đa, hạn tính bằng giờ (mặc định 168 giờ = 7 ngày) và danh sách email mời thẳng. */
export const CreateInviteRequest = named(
  "CreateInviteRequest",
  z.object({
    role: z.enum(["admin", "member", "guest"]).default("member"),
    maxUses: z.int().positive().max(1000).nullable().default(100),
    expiresInHours: z
      .int()
      .positive()
      .max(24 * 30)
      .nullable()
      .default(168),
    /** Mời thẳng qua email (tuỳ chọn). */
    emails: z.array(z.email()).max(50).optional(),
  }),
);
/** Kiểu của {@link CreateInviteRequest}. */
export type CreateInviteRequest = z.input<typeof CreateInviteRequest>;
/**
 * Xem trước một lời mời (tên xóm, ảnh, số thành viên, vai trò, còn hiệu lực không) trước khi người nhận quyết định vào xóm.
 * Trả về từ `GET /invites/:code`.
 */
export const InvitePreview = named(
  "InvitePreview",
  z.object({
    spaceId: Id,
    spaceName: z.string(),
    photoKey: PhotoKey.nullable(),
    memberCount: z.int().nonnegative(),
    role: Role,
    valid: z.boolean(),
  }),
);
/** Kiểu của {@link InvitePreview}. */
export type InvitePreview = z.output<typeof InvitePreview>;
/** Body của `POST /spaces/:spaceId/bans`: cấm một user khỏi xóm, kèm lý do tuỳ chọn. */
export const BanRequest = named(
  "BanRequest",
  z.object({ userId: Id, reason: z.string().max(500).optional() }),
);
/** Kiểu của {@link BanRequest}. */
export type BanRequest = z.input<typeof BanRequest>;

/**
 * Một món trong catalog đồ vật: giá (Xu), kích thước (ô), cấp xóm tối thiểu và đóng góp vào sao xóm.
 * Trả về từ `GET /items` và `/items/:itemKey`; `itemKey` là khoá tĩnh.
 */
export const Item = named(
  "Item",
  z.object({
    itemKey: StaticKey,
    kind: ItemKind,
    function: ItemFunction.nullable(),
    name: z.string(),
    description: z.string(),
    price: z.int().nonnegative(),
    /** Món có thể nâng cấp (kệ): giá từng cấp. */
    upgradePrices: z.array(z.int().nonnegative()),
    /** Cấp xóm tối thiểu để mua. */
    minSpaceLevel: z.int().min(1).max(4),
    /** Số ô chiếm. */
    footprint: z.object({ tw: z.int().positive(), th: z.int().positive() }),
    /** Đóng góp cho sao xóm. */
    stars: z.object({ utility: z.int().nonnegative(), scenery: z.int().nonnegative() }),
    /** Ưu tiên phát hành P0/P1/P2. */
    priority: z.enum(["P0", "P1", "P2"]),
  }),
);
/** Kiểu của {@link Item}. */
export type Item = z.output<typeof Item>;

/** Vị trí đặt đồ: toạ độ ô `tx, ty` (1 ô = 32px) và hướng `dir` (mặc định `down`). */
export const Placement = z.object({ tx: Tile, ty: Tile, dir: Dir.default("down") });
/** Body của `PATCH /space-items/:spaceItemId`: dời hoặc xoay một đồ đã đặt trong xóm: vị trí mới ({@link Placement}). */
export const MoveSpaceItemRequest = named("MoveSpaceItemRequest", Placement);
/** Kiểu của {@link MoveSpaceItemRequest}. */
export type MoveSpaceItemRequest = z.input<typeof MoveSpaceItemRequest>;

export const VOTE_REASON_MAX = 200;

/** Body mua món furniture bằng quỹ xóm. Không có placement thì cất vào kho của space. */
export const SpacePurchaseRequest = named(
  "SpacePurchaseRequest",
  z.object({
    itemKey: StaticKey,
    placement: Placement.optional(),
    reason: z.string().trim().min(1).max(VOTE_REASON_MAX).optional(),
  }),
  "Mua món furniture bằng quỹ xóm. Không có placement thì cất vào kho của space.",
);
/** Kiểu của {@link SpacePurchaseRequest}. */
export type SpacePurchaseRequest = z.input<typeof SpacePurchaseRequest>;
/** Body mua món wearable cho cá nhân bằng Xu trong ví của mình. */
export const UserPurchaseRequest = named("UserPurchaseRequest", z.object({ itemKey: StaticKey }));
/** Kiểu của {@link UserPurchaseRequest}. */
export type UserPurchaseRequest = z.input<typeof UserPurchaseRequest>;
/** Một giao dịch mua đồ: món, giá (Xu), ví trả tiền (user hoặc xóm), người mua và đồ nhận được. */
export const Purchase = named(
  "Purchase",
  z.object({
    purchaseId: Id,
    itemKey: StaticKey,
    walletOwner: WalletOwner,
    price: z.int().nonnegative(),
    buyer: UserSummary,
    spaceItemId: Id.nullable(),
    userItemId: Id.nullable(),
    createdAt: IsoDateTime,
  }),
);
/** Kiểu của {@link Purchase}. */
export type Purchase = z.output<typeof Purchase>;
/** Một cuộc bình chọn mua món đắt tiền bằng quỹ xóm: đếm phiếu, số phiếu cần, phiếu của tôi và hạn đóng. */
export const Vote = named(
  "Vote",
  z.object({
    voteId: Id,
    spaceId: Id,
    itemKey: StaticKey,
    price: z.int().nonnegative(),
    placement: Placement.nullable(),
    createdBy: UserSummary,
    reason: z.string(),
    canVote: z.boolean(),
    bought: z.boolean(),
    state: z.enum(VOTE_STATES),
    yes: z.int().nonnegative(),
    no: z.int().nonnegative(),
    needed: z.int().positive(),
    minYes: z.int().positive(),
    myBallot: z.enum(["yes", "no"]).nullable(),
    closesAt: IsoDateTime,
    createdAt: IsoDateTime,
  }),
);
/** Kiểu của {@link Vote}. */
export type Vote = z.output<typeof Vote>;
export const PurchaseResult = named(
  "PurchaseResult",
  z.discriminatedUnion("outcome", [
    z.object({ outcome: z.literal("completed"), purchase: Purchase, spaceItem: SpaceItem.nullable() }),
    z.object({ outcome: z.literal("vote_required"), vote: Vote }),
  ]),
);
/** Kiểu của {@link PurchaseResult}. */
export type PurchaseResult = z.output<typeof PurchaseResult>;
/** Body bỏ phiếu cho một {@link Vote}: `yes` (đồng ý) hoặc `no`. */
export const BallotRequest = named("BallotRequest", z.object({ ballot: z.enum(["yes", "no"]) }));
/** Kiểu của {@link BallotRequest}. */
export type BallotRequest = z.input<typeof BallotRequest>;

/** Số dư một ví: ví của user hoặc của xóm, theo loại tiền (Xu hoặc XP). */
export const Wallet = named(
  "Wallet",
  z.object({ owner: WalletOwner, ownerId: Id, currency: Currency, balance: z.int(), updatedAt: IsoDateTime }),
);
/** Kiểu của {@link Wallet}. */
export type Wallet = z.output<typeof Wallet>;
/**
 * Tóm tắt ví của tôi: Xu, XP, cấp user, XP cần cho cấp kế và số Xu đã kiếm hôm nay.
 * Hiện ở thanh trên của giao diện.
 */
export const MyWallets = named(
  "MyWallets",
  z.object({
    coins: z.int(),
    xp: z.int().nonnegative(),
    userLevel: z.int().min(1),
    nextLevelXp: z.int().nonnegative(),
    todayEarnedCoins: z.int().nonnegative(),
  }),
);
/** Kiểu của {@link MyWallets}. */
export type MyWallets = z.output<typeof MyWallets>;
/** Quỹ xóm (ví Xu chung): số dư, tổng đã góp, cấp xóm và mốc Xu để lên cấp kế (null nếu đã tối đa). */
export const Fund = named(
  "Fund",
  z.object({
    balance: z.int(),
    totalContributed: z.int().nonnegative(),
    spaceLevel: z.int().min(1).max(4),
    nextLevelAt: z.int().nonnegative().nullable(),
  }),
);
/** Kiểu của {@link Fund}. */
export type Fund = z.output<typeof Fund>;
/**
 * Một dòng sổ cái: thay đổi số dư (`delta`) của một ví, số dư sau đó, lý do và người gây ra.
 * Trả về từ `GET /me/ledger` (ví cá nhân) và `GET /spaces/:spaceId/ledger` (quỹ xóm).
 */
export const LedgerEntry = named(
  "LedgerEntry",
  z.object({
    ledgerEntryId: Id,
    owner: WalletOwner,
    ownerId: Id,
    currency: Currency,
    delta: z.int(),
    balanceAfter: z.int(),
    reason: LedgerReason,
    /** Người gây ra (người mua, người góp, người được thưởng). */
    actor: UserSummary.nullable(),
    ref: z.object({ kind: z.string(), id: Id }).nullable(),
    createdAt: IsoDateTime,
  }),
);
/** Kiểu của {@link LedgerEntry}. */
export type LedgerEntry = z.output<typeof LedgerEntry>;
export const FundContributionRequest = named(
  "FundContributionRequest",
  z.object({ amount: z.int().positive() }),
);
/** Kiểu của {@link FundContributionRequest}. */
export type FundContributionRequest = z.input<typeof FundContributionRequest>;

/**
 * Một nhiệm vụ (quest) của user hoặc xóm, gồm công trình (build): tiến độ, mục tiêu, thưởng Xu và trạng thái.
 * Trả về từ `GET /me/quests`, `GET /spaces/:spaceId/quests` và `POST /quests/:questId/contributions`.
 */
export const Quest = named(
  "Quest",
  z.object({
    questId: Id,
    questKey: StaticKey,
    scope: z.enum(QUEST_SCOPES),
    kind: z.enum(QUEST_KINDS),
    title: z.string(),
    description: z.string(),
    progress: z.record(z.string(), z.number()),
    target: z.record(z.string(), z.number()),
    rewardCoins: z.int().nonnegative(),
    /** Công trình: area sẽ mở. */
    areaKey: MapKey.nullable(),
    state: z.enum(QUEST_STATES),
    endsAt: IsoDateTime.nullable(),
  }),
);
/** Kiểu của {@link Quest}. */
export type Quest = z.output<typeof Quest>;
/** Body của `POST /quests/:questId/contributions`: góp Xu cho một công trình, số Xu (1–100.000) và nguồn `self` (ví mình) hoặc `fund` (quỹ xóm, owner/admin). */
export const BuildContributionRequest = named(
  "BuildContributionRequest",
  z.object({ amount: z.int().min(1).max(100_000), source: z.enum(BUILD_SOURCES) }),
);
/** Kiểu của {@link BuildContributionRequest}. */
export type BuildContributionRequest = z.input<typeof BuildContributionRequest>;
/** Thống kê hoạt động của xóm trong 7 hoặc 30 ngày: thành viên hoạt động, phút tập trung, tụ họp, sự kiện, file chia sẻ, Xu kiếm được và số liệu theo ngày. */
export const TableTennisStanding = named(
  "TableTennisStanding",
  z.object({ user: UserSummary, look: Look, wins: z.int().nonnegative(), losses: z.int().nonnegative() }),
);
export type TableTennisStanding = z.infer<typeof TableTennisStanding>;

export const TableTennisStandings = named(
  "TableTennisStandings",
  z.object({ items: z.array(TableTennisStanding) }),
);
export type TableTennisStandings = z.infer<typeof TableTennisStandings>;

export const SpaceStats = named(
  "SpaceStats",
  z.object({
    range: z.enum(["7d", "30d"]),
    activeMembers: z.int().nonnegative(),
    focusMinutes: z.int().nonnegative(),
    gatherings: z.int().nonnegative(),
    meetups: z.int().nonnegative(),
    filesShared: z.int().nonnegative(),
    coinsEarned: z.int().nonnegative(),
    daily: z.array(
      z.object({
        date: z.iso.date(),
        activeMembers: z.int().nonnegative(),
        focusMinutes: z.int().nonnegative(),
      }),
    ),
  }),
);
/** Kiểu của {@link SpaceStats}. */
export type SpaceStats = z.output<typeof SpaceStats>;

// ---------- endpoint ----------
const tag = "spaces";
const MemberParams = z.object({ spaceId: Id, userId: z.union([Id, z.literal("me")]) });
const tagM = "members";
const tagZ = "zones";
const tagB = "builds";
const tagI = "items";
const tagW = "wallet";
/** Các endpoint của file này theo thứ tự khai báo; giữ kiểu literal để `EndpointMap` suy ra kiểu theo `operationId`. */
export const spacesEndpoints = [
  defineEndpoint({
    operationId: "listTemplates",
    method: "GET",
    path: "/templates",
    tag,
    summary: "Mẫu xóm để tạo space",
    auth: "public",
    permission: "ai cũng xem được",
    response: z.object({ items: z.array(Template) }),
  }),
  defineEndpoint({
    operationId: "listSpaces",
    method: "GET",
    path: "/spaces",
    tag,
    summary: "Khám phá space public, hoặc tra theo slug",
    auth: "optional",
    permission: "ai cũng gọi được (chỉ trả public; slug thì cả unlisted)",
    query: z.object({ slug: Slug.optional(), q: z.string().max(100).optional(), ...CursorQuery.shape }),
    response: page(Space),
  }),
  defineEndpoint({
    operationId: "listMySpaces",
    method: "GET",
    path: "/me/spaces",
    tag,
    summary: "Space tôi là thành viên (ghim lên đầu)",
    auth: "user",
    permission: "chính mình",
    response: z.object({ items: z.array(z.object({ space: Space, memberSettings: MemberSettings })) }),
  }),
  defineEndpoint({
    operationId: "createSpace",
    method: "POST",
    path: "/spaces",
    tag,
    summary: "Tạo space từ mẫu xóm",
    auth: "user",
    permission: "đã đăng nhập; tối đa 5 space làm owner (đề xuất)",
    body: CreateSpaceRequest,
    response: Space,
    status: 201,
    idempotent: true,
    rateLimit: [{ limit: 5, window: "day", scope: "user" }],
  }),
  defineEndpoint({
    operationId: "getSpace",
    method: "GET",
    path: "/spaces/:spaceId",
    tag,
    summary: "Thông tin space",
    auth: "optional",
    permission: "public/unlisted: ai cũng xem; private: member",
    params: SpaceParams,
    response: Space,
  }),
  defineEndpoint({
    operationId: "updateSpace",
    method: "PATCH",
    path: "/spaces/:spaceId",
    tag,
    summary: "Edit the xóm's details, joinPolicy and time zone (only the owner changes the time zone)",
    auth: "user",
    permission: "owner/admin (theo 02-domain)",
    params: SpaceParams,
    body: UpdateSpaceRequest,
    response: Space,
    notes:
      "Time zone: owner only; at most once a day, effective from the next 00:00 in the old time zone; over the limit returns 409 quota_exceeded. `approval` xóm: `joinSpace` returns 403, the applicant uses `createJoinRequest` (02 §2.3). Changing visibility to private cancels every pending JoinRequest in the same transaction and publishes join.resolved for each after commit; changing joinPolicy to open approves nobody.",
  }),
  defineEndpoint({
    operationId: "createSpacePhotoUpload",
    method: "POST",
    path: "/spaces/:spaceId/photo-uploads",
    tag,
    summary: "Request an upload ticket for a space photo",
    auth: "user",
    permission: "owner/admin (per 02-domain)",
    params: SpaceParams,
    body: PhotoUploadRequest,
    response: PhotoUploadResponse,
    status: 201,
    notes:
      "Accepts the same WebP and JPEG formats and 2 MB size limit as profile photo uploads. The ticket lasts five minutes and its photoKey uses `.webp` for image/webp or `.jpg` for image/jpeg; after PUT, call PATCH /spaces/:spaceId with photoKey.",
  }),
  defineEndpoint({
    operationId: "deleteSpace",
    method: "DELETE",
    path: "/spaces/:spaceId",
    tag,
    summary: "Xoá space",
    auth: "user",
    permission: "owner",
    params: SpaceParams,
    response: null,
    status: 204,
    notes:
      "Every pending JoinRequest of the xóm becomes cancelled in the same transaction; publishes join.resolved for each after commit.",
  }),
  defineEndpoint({
    operationId: "getWorld",
    method: "GET",
    path: "/spaces/:spaceId/world",
    tag,
    summary: "Bản đồ, zone, area, đồ vật để tải trước",
    auth: "user",
    permission: "member/guest",
    params: SpaceParams,
    response: World,
  }),
  defineEndpoint({
    operationId: "listTableTennisStandings",
    method: "GET",
    path: "/spaces/:spaceId/table-tennis/standings",
    tag,
    summary: "Bảng xếp hạng bóng bàn của xóm",
    auth: "user",
    permission: "member",
    params: SpaceParams,
    response: TableTennisStandings,
  }),
  defineEndpoint({
    operationId: "getSpaceStats",
    method: "GET",
    path: "/spaces/:spaceId/stats",
    tag,
    summary: "Thống kê hoạt động",
    auth: "user",
    permission: "owner/admin",
    params: SpaceParams,
    query: z.object({ range: z.enum(["7d", "30d"]).default("7d") }),
    response: SpaceStats,
  }),

  defineEndpoint({
    operationId: "listMembers",
    method: "GET",
    path: "/spaces/:spaceId/members",
    tag: tagM,
    summary: "Thành viên",
    auth: "user",
    permission: "member",
    params: SpaceParams,
    query: z.object({ role: Role.optional(), ...CursorQuery.shape }),
    response: page(Member),
  }),
  defineEndpoint({
    operationId: "joinSpace",
    method: "POST",
    path: "/spaces/:spaceId/members",
    tag: tagM,
    summary: "Join a public or unlisted space (become a member)",
    auth: "user",
    permission:
      "public or unlisted space with joinPolicy open (approval: 403, use createJoinRequest); a free slot unless already a member",
    params: SpaceParams,
    response: Member,
    status: 201,
    notes:
      "Keeps Member/201; an approval xóm returns 403 and the requester uses createJoinRequest. Private or deleted: 404; 50 members already: 409 quota_exceeded; a current member calling again keeps their role even when the xóm is full.",
  }),
  defineEndpoint({
    operationId: "createJoinRequest",
    method: "POST",
    path: "/spaces/:spaceId/join-requests",
    tag: tagM,
    summary: "Ask to join a xóm that needs approval",
    auth: "user",
    permission:
      "a user who is not a member and not banned; a public or unlisted xóm with joinPolicy approval",
    params: SpaceParams,
    response: JoinRequest,
    status: 201,
    rateLimit: [{ limit: 5, window: "minute", scope: "user" }],
    notes:
      "A repeat while pending returns the same request/201. Already a member or policy open: 409 conflict; private or deleted: 404; banned: 403. The 24-hour wait after a rejection, counted from resolvedAt, is a service rule: a new request before then returns 429 rate_limited with retryAfterMs. Requests do not expire and take no role or reason. Publishes join.requested after commit.",
  }),
  defineEndpoint({
    operationId: "listJoinRequests",
    method: "GET",
    path: "/spaces/:spaceId/join-requests",
    tag: tagM,
    summary: "List requests to join the xóm",
    auth: "user",
    permission: "owner/admin of the xóm",
    params: SpaceParams,
    query: z.object({ state: JoinRequestState.default("pending"), ...CursorQuery.shape }),
    response: page(JoinRequest),
    notes:
      "Newest first by createdAt/id; HMAC cursor per spec/05 §4. Current permission is always checked, also when opened from an old notification.",
  }),
  defineEndpoint({
    operationId: "getMyJoinRequest",
    method: "GET",
    path: "/spaces/:spaceId/join-requests/me",
    tag: tagM,
    summary: "My latest request to join the xóm",
    auth: "user",
    permission: "the requester; a public or unlisted xóm, or already a member",
    params: SpaceParams,
    response: JoinRequest,
    notes:
      "No request yet: 404. A deleted xóm, or a private one the requester is not a member of: 404. Returns the latest by createdAt/id and takes no userId from the client.",
  }),
  defineEndpoint({
    operationId: "resolveJoinRequest",
    method: "PATCH",
    path: "/join-requests/:joinRequestId",
    tag: tagM,
    summary: "Approve or reject a request to join",
    auth: "user",
    permission: "owner/admin of the xóm of the request",
    params: z.object({ joinRequestId: Id }),
    body: ResolveJoinRequestRequest,
    response: JoinRequest,
    notes:
      "Locks the xóm and the request and checks permission, ban and policy again. Approving adds the member and ends the request atomically; 50 members of every role at most, when full: 409 quota_exceeded and the request stays pending. Repeating the same decision returns the earlier result; already ended with another decision: 409 conflict. Publishes join.resolved after commit.",
  }),
  defineEndpoint({
    operationId: "cancelJoinRequest",
    method: "DELETE",
    path: "/join-requests/:joinRequestId",
    tag: tagM,
    summary: "Cancel my request to join",
    auth: "user",
    permission: "the requester; someone else's request returns 404",
    params: z.object({ joinRequestId: Id }),
    response: null,
    status: 204,
    notes:
      "pending becomes cancelled with resolvedBy set to the requester; calling again on cancelled still returns 204. approved/rejected: 409 conflict. History is not deleted; publishes join.resolved after commit, and worker sends no result notification for cancelled.",
  }),
  defineEndpoint({
    operationId: "updateMember",
    method: "PATCH",
    path: "/spaces/:spaceId/members/:userId",
    tag: tagM,
    summary: "Đổi vai trò",
    auth: "user",
    permission: "owner; admin đổi được member/guest (theo 02-domain)",
    params: MemberParams,
    body: UpdateMemberRequest,
    response: Member,
  }),
  defineEndpoint({
    operationId: "removeMember",
    method: "DELETE",
    path: "/spaces/:spaceId/members/:userId",
    tag: tagM,
    summary: "Rời space (userId = me) hoặc mời ra",
    auth: "user",
    permission: "chính mình; owner/admin với người có vai trò thấp hơn",
    params: MemberParams,
    response: null,
    status: 204,
    notes: "Owner không tự rời được, phải chuyển quyền trước.",
  }),
  defineEndpoint({
    operationId: "transferOwnership",
    method: "POST",
    path: "/spaces/:spaceId/owner-transfers",
    tag: tagM,
    summary: "Chuyển quyền chủ xóm",
    auth: "user",
    permission: "owner",
    params: SpaceParams,
    body: TransferOwnershipRequest,
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "getMyMemberSettings",
    method: "GET",
    path: "/spaces/:spaceId/members/me/settings",
    tag: tagM,
    summary: "Cài đặt của tôi trong xóm",
    auth: "user",
    permission: "member/guest",
    params: SpaceParams,
    response: MemberSettings,
  }),
  defineEndpoint({
    operationId: "updateMyMemberSettings",
    method: "PATCH",
    path: "/spaces/:spaceId/members/me/settings",
    tag: tagM,
    summary: "Sửa một phần cài đặt trong xóm",
    auth: "user",
    permission: "member/guest",
    params: SpaceParams,
    body: UpdateMemberSettingsRequest,
    response: MemberSettings,
    notes: "revision lệch → 409.",
  }),
  defineEndpoint({
    operationId: "listInvites",
    method: "GET",
    path: "/spaces/:spaceId/invites",
    tag: tagM,
    summary: "Lời mời đang hiệu lực",
    auth: "user",
    permission: "owner/admin",
    params: SpaceParams,
    response: z.object({ items: z.array(Invite) }),
  }),
  defineEndpoint({
    operationId: "createInvite",
    method: "POST",
    path: "/spaces/:spaceId/invites",
    tag: tagM,
    summary: "Tạo link/mã mời",
    auth: "user",
    permission: "owner/admin (member nếu space cho phép, theo 02-domain)",
    params: SpaceParams,
    body: CreateInviteRequest,
    response: Invite,
    status: 201,
  }),
  defineEndpoint({
    operationId: "revokeInvite",
    method: "DELETE",
    path: "/spaces/:spaceId/invites/:inviteId",
    tag: tagM,
    summary: "Thu hồi lời mời",
    auth: "user",
    permission: "owner/admin",
    params: z.object({ spaceId: Id, inviteId: Id }),
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "previewInvite",
    method: "GET",
    path: "/invites/:code",
    tag: tagM,
    summary: "Xem trước lời mời",
    auth: "public",
    permission: "có mã",
    params: z.object({ code: z.string().min(6).max(32) }),
    response: InvitePreview,
    rateLimit: [{ limit: 30, window: "minute", scope: "ip" }],
  }),
  defineEndpoint({
    operationId: "acceptInvite",
    method: "POST",
    path: "/invites/:code/accept",
    tag: tagM,
    summary: "Nhận lời mời, thành thành viên",
    auth: "user",
    permission: "có mã hợp lệ",
    params: z.object({ code: z.string().min(6).max(32) }),
    response: Member,
    status: 201,
    notes:
      "A full xóm (50 members of every role): 409 quota_exceeded. The pending JoinRequest of the caller becomes cancelled in the same transaction; publishes join.resolved after commit.",
  }),
  defineEndpoint({
    operationId: "banMember",
    method: "POST",
    path: "/spaces/:spaceId/bans",
    tag: "moderation",
    summary: "Cấm một user khỏi space",
    auth: "user",
    permission: "owner/admin",
    params: SpaceParams,
    body: BanRequest,
    response: null,
    status: 204,
    notes:
      "The pending JoinRequest of the banned user becomes cancelled in the same transaction; publishes join.resolved after commit.",
  }),
  defineEndpoint({
    operationId: "unbanMember",
    method: "DELETE",
    path: "/spaces/:spaceId/bans/:userId",
    tag: "moderation",
    summary: "Bỏ cấm",
    auth: "user",
    permission: "owner/admin",
    params: z.object({ spaceId: Id, userId: Id }),
    response: null,
    status: 204,
  }),

  defineEndpoint({
    operationId: "listZones",
    method: "GET",
    path: "/spaces/:spaceId/zones",
    tag: tagZ,
    summary: "Zone và cài đặt",
    auth: "user",
    permission: "member/guest",
    params: SpaceParams,
    response: z.object({ items: z.array(Zone) }),
  }),
  defineEndpoint({
    operationId: "updateZone",
    method: "PATCH",
    path: "/spaces/:spaceId/zones/:zoneId",
    tag: tagZ,
    summary: "Rename a zone",
    auth: "user",
    permission: "owner/admin",
    params: z.object({ spaceId: Id, zoneId: Id }),
    body: UpdateZoneRequest,
    response: Zone,
    notes:
      "Emits zone.configured → world sends zone:configured. 409 conflict if the name is taken in the space.",
  }),
  defineEndpoint({
    operationId: "getZoneAccess",
    method: "GET",
    path: "/zones/:zoneId/access",
    tag: tagZ,
    summary: "Danh sách được vào zone private",
    auth: "user",
    permission: "owner/admin",
    params: z.object({ zoneId: Id }),
    response: ZoneAccess,
  }),
  defineEndpoint({
    operationId: "replaceZoneAccess",
    method: "PUT",
    path: "/zones/:zoneId/access",
    tag: tagZ,
    summary: "Thay danh sách được vào zone private",
    auth: "user",
    permission: "owner/admin",
    params: z.object({ zoneId: Id }),
    body: ZoneAccess,
    response: ZoneAccess,
  }),

  defineEndpoint({
    operationId: "listSpaceQuests",
    method: "GET",
    path: "/spaces/:spaceId/quests",
    tag: tagB,
    summary: "Nhiệm vụ của space, gồm công trình (kind = build)",
    auth: "user",
    permission: "member/guest",
    params: SpaceParams,
    query: z.object({ kind: z.enum(QUEST_KINDS).optional() }),
    response: z.object({ items: z.array(Quest) }),
  }),
  defineEndpoint({
    operationId: "listMyQuests",
    method: "GET",
    path: "/me/quests",
    tag: tagB,
    summary: "Nhiệm vụ tuần của tôi",
    auth: "user",
    permission: "chính mình",
    response: z.object({ items: z.array(Quest) }),
  }),
  defineEndpoint({
    operationId: "contributeToBuild",
    method: "POST",
    path: "/quests/:questId/contributions",
    tag: tagB,
    summary: "Góp Xu cho công trình (từ ví mình, hoặc từ quỹ xóm nếu là owner/admin)",
    auth: "user",
    permission: "self: member; fund: owner/admin",
    params: z.object({ questId: Id }),
    body: BuildContributionRequest,
    response: Quest,
    status: 201,
    idempotent: true,
    notes:
      "api ghi ledger (`purchase`, ref `build`) rồi phát build.contributed; worker cộng tiến độ. Đủ mọi mục: worker ghi space_areas, phát area.unlocked. 409 quest_not_active.",
  }),

  defineEndpoint({
    operationId: "listItems",
    method: "GET",
    path: "/items",
    tag: tagI,
    summary: "Catalog món (cửa hàng)",
    auth: "public",
    permission: "ai cũng xem được",
    query: z.object({ kind: ItemKind.optional() }),
    response: z.object({ items: z.array(Item) }),
  }),
  defineEndpoint({
    operationId: "getItem",
    method: "GET",
    path: "/items/:itemKey",
    tag: tagI,
    summary: "Một món",
    auth: "public",
    permission: "ai cũng xem được",
    params: z.object({ itemKey: StaticKey }),
    response: Item,
  }),
  defineEndpoint({
    operationId: "listSpaceItems",
    method: "GET",
    path: "/spaces/:spaceId/items",
    tag: tagI,
    summary: "Đồ vật của space (cả trong kho)",
    auth: "user",
    permission: "member/guest",
    params: SpaceParams,
    query: z.object({ stored: z.stringbool().optional() }),
    response: z.object({ items: z.array(SpaceItem) }),
  }),
  defineEndpoint({
    operationId: "moveSpaceItem",
    method: "PATCH",
    path: "/space-items/:spaceItemId",
    tag: tagI,
    summary: "Dời đồ vật (hoặc lấy từ kho ra đặt)",
    auth: "user",
    permission: "owner/admin (theo 02-domain)",
    params: z.object({ spaceItemId: Id }),
    body: MoveSpaceItemRequest,
    response: SpaceItem,
    notes: "Phát item.moved → item:moved.",
  }),
  defineEndpoint({
    operationId: "storeSpaceItem",
    method: "DELETE",
    path: "/space-items/:spaceItemId",
    tag: tagI,
    summary: "Cất đồ vật vào kho (đồ builtin như tủ, lịch không cất được)",
    auth: "user",
    permission: "owner/admin",
    params: z.object({ spaceItemId: Id }),
    response: null,
    status: 204,
  }),
  defineEndpoint({
    operationId: "upgradeSpaceItem",
    method: "POST",
    path: "/space-items/:spaceItemId/upgrades",
    tag: tagI,
    summary: "Nâng cấp đồ vật (kệ tài liệu) bằng quỹ xóm",
    auth: "user",
    permission: "owner/admin (theo 02-domain)",
    params: z.object({ spaceItemId: Id }),
    response: PurchaseResult,
    status: 201,
    idempotent: true,
  }),
  defineEndpoint({
    operationId: "createSpacePurchase",
    method: "POST",
    path: "/spaces/:spaceId/purchases",
    tag: tagI,
    summary: "Mua món cho space bằng quỹ xóm",
    auth: "user",
    permission: "Owner/Admin; above 500 Xu any member with an account of 3 days may open a vote",
    params: SpaceParams,
    body: SpacePurchaseRequest,
    response: PurchaseResult,
    status: 201,
    idempotent: true,
    notes:
      "202 vote_required with a Vote for prices above 500 Xu (reason required). 400 validation_failed when a zoneOnly item has no placement or the position is not allowed. 409 insufficient_funds, slot_limit_reached or level_required.",
  }),
  defineEndpoint({
    operationId: "listSpacePurchases",
    method: "GET",
    path: "/spaces/:spaceId/purchases",
    tag: tagI,
    summary: "Lịch sử mua của space",
    auth: "user",
    permission: "member",
    params: SpaceParams,
    query: CursorQuery,
    response: page(Purchase),
  }),
  defineEndpoint({
    operationId: "createUserPurchase",
    method: "POST",
    path: "/me/purchases",
    tag: tagI,
    summary: "Mua wearable bằng Xu cá nhân",
    auth: "user",
    permission: "chính mình",
    body: UserPurchaseRequest,
    response: Purchase,
    status: 201,
    idempotent: true,
  }),
  defineEndpoint({
    operationId: "listVotes",
    method: "GET",
    path: "/spaces/:spaceId/votes",
    tag: tagI,
    summary: "Bình chọn mua đồ",
    auth: "user",
    permission: "member",
    params: SpaceParams,
    query: z.object({ state: z.enum(VOTE_STATES).optional(), ...CursorQuery.shape }),
    response: page(Vote),
  }),
  defineEndpoint({
    operationId: "getVote",
    method: "GET",
    path: "/votes/:voteId",
    tag: tagI,
    summary: "Một bình chọn",
    auth: "user",
    permission: "member",
    params: z.object({ voteId: Id }),
    response: Vote,
  }),
  defineEndpoint({
    operationId: "castBallot",
    method: "PUT",
    path: "/votes/:voteId/ballot",
    tag: tagI,
    summary: "Bỏ phiếu (bỏ lại thì ghi đè)",
    auth: "user",
    permission: "member (guest không bỏ phiếu)",
    params: z.object({ voteId: Id }),
    body: BallotRequest,
    response: Vote,
  }),
  defineEndpoint({
    operationId: "cancelVote",
    method: "DELETE",
    path: "/votes/:voteId",
    tag: tagI,
    summary: "Huỷ bình chọn đang mở",
    auth: "user",
    permission: "người tạo hoặc owner/admin",
    params: z.object({ voteId: Id }),
    response: null,
    status: 204,
  }),

  defineEndpoint({
    operationId: "getMyWallets",
    method: "GET",
    path: "/me/wallets",
    tag: tagW,
    summary: "Xu, XP, cấp của tôi",
    auth: "user",
    permission: "chính mình",
    response: MyWallets,
  }),
  defineEndpoint({
    operationId: "listMyLedger",
    method: "GET",
    path: "/me/ledger",
    tag: tagW,
    summary: "Sổ Xu cá nhân",
    auth: "user",
    permission: "chính mình",
    query: z.object({ currency: Currency.optional(), ...CursorQuery.shape }),
    response: page(LedgerEntry),
  }),
  defineEndpoint({
    operationId: "getFund",
    method: "GET",
    path: "/spaces/:spaceId/fund",
    tag: tagW,
    summary: "Quỹ xóm và cấp xóm",
    auth: "user",
    permission: "member/guest",
    params: SpaceParams,
    response: Fund,
  }),
  defineEndpoint({
    operationId: "listFundLedger",
    method: "GET",
    path: "/spaces/:spaceId/ledger",
    tag: tagW,
    summary: "Sổ quỹ (công khai cho thành viên)",
    auth: "user",
    permission: "member",
    params: SpaceParams,
    query: CursorQuery,
    response: page(LedgerEntry),
  }),
  defineEndpoint({
    operationId: "contributeToFund",
    method: "POST",
    path: "/spaces/:spaceId/fund/contributions",
    tag: tagW,
    summary: "Góp Xu cá nhân vào quỹ xóm",
    auth: "user",
    permission: "member",
    params: SpaceParams,
    body: FundContributionRequest,
    response: Fund,
    status: 201,
    idempotent: true,
  }),
];

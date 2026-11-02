/**
 * Kiểu cơ bản dùng chung cho realtime, BusEvent và REST.
 * Tên theo spec/00-glossary.md. Schema có tên công khai đăng ký qua `named` (xem registry.ts).
 */
import { z } from "zod";
import {
  ACTIVITIES,
  CHAT_CHANNELS,
  CURRENCIES,
  DIRS,
  ERROR_CODES,
  ITEM_FUNCTIONS,
  ITEM_KINDS,
  LEDGER_REASONS,
  PRESENCE_STATES,
  RHYTHM_PHASES,
  RHYTHMS,
  ROLES,
  TILE_PX,
  WALLET_OWNERS,
  ZONE_MODES,
  ZONE_PRIVACIES,
} from "./enums.ts";
import { named } from "./registry.ts";

// ---------- ID, thời gian, toạ độ ----------

/** UUIDv7 dạng chuỗi, định danh mọi thực thể. Trường tham chiếu đặt tên `<entity>Id` (ví dụ `zoneId`). */
export const Id = z.uuid({ version: "v7" });
/** Kiểu chuỗi UUIDv7 của {@link Id}. */
export type Id = z.infer<typeof Id>;

/** Thời gian trong REST: ISO 8601 UTC, ví dụ `2026-10-17T08:30:00.000Z`. */
export const IsoDateTime = z.iso.datetime();
/** Ngày lịch `YYYY-MM-DD`. Khi nói về "ngày" (giới hạn ngày, chuỗi) thì tính theo múi giờ `Asia/Ho_Chi_Minh`. */
export const IsoDate = z.iso.date();
/** Thời gian trong realtime và BusEvent: epoch tính bằng mili giây, theo đồng hồ server (trường `t`). */
export const EpochMs = z.int().nonnegative();

/** Toạ độ pixel thế giới (số nguyên, `x`/`y`). 1 ô = {@link TILE_PX} px. */
export const Px = z.int().min(0).max(1_000_000);
/** Toạ độ ô trên bản đồ (số nguyên, `tx`/`ty`). 1 ô = {@link TILE_PX} px. */
export const Tile = z.int().min(0).max(10_000);

/** Khoá tĩnh ổn định mãi mãi (catalog, template, area, emote…), dạng `snake_case`, ví dụ `fame_board`, `team_office`. */
export const StaticKey = z
  .string()
  .regex(/^[a-z][a-z0-9_]*$/)
  .max(64);
/** Khoá của object trong bản đồ Tiled (`area:<key>`, `zone:<key>`), dạng `kebab-case`, ví dụ `meeting-a`. */
export const MapKey = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(64);
/** Tên người dùng `@handle`: chữ thường, số, `_`, `.`; 3–30 ký tự (đề xuất). Không gồm ký tự `@`. */
export const Handle = z.string().regex(/^[a-z0-9_]{3,30}$/);
/** Tên hiển thị của user (trên avatar và hồ sơ), 1–50 ký tự, đã cắt khoảng trắng hai đầu. */
export const DisplayName = z.string().trim().min(1).max(50);
/** Khoá object trong R2 của ảnh đại diện (không phải URL). */
export const PhotoKey = z.string().min(1).max(256);
/** Đường dẫn đẹp của xóm (`xom.app/<slug>`): `kebab-case`, 3–40 ký tự. */
export const Slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .min(3)
  .max(40);
/** Khoá biểu cảm (Emote), ví dụ `wave`, `heart`, `laugh`. Danh sách do 02-domain và 13-avatar quy định. */
export const EmoteKey = StaticKey;
/** Emoji của một Reaction: một cụm emoji, tối đa 16 byte. */
export const ReactionEmoji = z.string().min(1).max(16);
/** Chuỗi URL hợp lệ. */
export const Url = z.url();

// ---------- enum zod ----------

/** Hướng nhìn: `down`, `left`, `right`, `up` (xem {@link DIRS}). */
export const Dir = z.enum(DIRS);
/** Vai trò thành viên trong xóm: `owner`, `admin`, `member`, `guest` (xem {@link ROLES}). */
export const Role = z.enum(ROLES);
/** Cài đặt lâu dài của zone: `open` hoặc `private` (xem {@link ZONE_PRIVACIES}). */
export const ZonePrivacy = z.enum(ZONE_PRIVACIES);
/** Chế độ âm thanh của zone: `talk`, `quiet`, `stage` (xem {@link ZONE_MODES}). */
export const ZoneMode = z.enum(ZONE_MODES);
/** Trạng thái hiện diện: `online`, `away`, `busy`, `offline` (xem {@link PRESENCE_STATES}). */
export const PresenceState = z.enum(PRESENCE_STATES);
/** Hoạt động kèm trạng thái hiện diện: `focusing`, `in_meetup`, `sharing_screen` (xem {@link ACTIVITIES}). */
export const Activity = z.enum(ACTIVITIES);
/** Loại tiền: `coin` hoặc `xp` (xem {@link CURRENCIES}). */
export const Currency = z.enum(CURRENCIES);
/** Chủ ví: `user` hoặc `space` (quỹ xóm) (xem {@link WALLET_OWNERS}). */
export const WalletOwner = z.enum(WALLET_OWNERS);
/** Lý do của một dòng sổ cái (xem {@link LEDGER_REASONS}). */
export const LedgerReason = z.enum(LEDGER_REASONS);
/** Nhịp của phiên tập trung: `free`, `25_5`, `50_10` (xem {@link RHYTHMS}). */
export const Rhythm = z.enum(RHYTHMS);
/** Nhịp chung của zone, chỉ nhận `25_5` hoặc `50_10` (không có `free`). */
export const ZoneRhythmKind = z.enum(["25_5", "50_10"]);
/** Pha hiện tại của nhịp chung: `work` hoặc `break` (xem {@link RHYTHM_PHASES}). */
export const RhythmPhase = z.enum(RHYTHM_PHASES);
/** Kênh chat: `space`, `zone`, `dm` (xem {@link CHAT_CHANNELS}). */
export const ChatChannel = z.enum(CHAT_CHANNELS);
/** Loại món trong catalog: `furniture` hoặc `wearable` (xem {@link ITEM_KINDS}). */
export const ItemKind = z.enum(ITEM_KINDS);
/** Công dụng của món `furniture` (xem {@link ITEM_FUNCTIONS}). */
export const ItemFunction = z.enum(ITEM_FUNCTIONS);
/** Mã lỗi chung cho REST (`error.code`) và realtime (`message:rejected.code`), xem {@link ERROR_CODES}. */
export const ErrorCode = named("ErrorCode", z.enum(ERROR_CODES), "Mã lỗi chung cho REST và realtime.");
/** Kiểu của {@link ErrorCode}. */
export type ErrorCode = z.output<typeof ErrorCode>;

// ---------- Look, Presence ----------

/** Khoá biến thể màu của một món wearable: số thứ tự hai chữ số, trùng đuôi tên file ảnh (`"01"`, `"07"`). */
export const LookVariant = z.string().regex(/^[0-9]{2}$/);

/**
 * Một phần của diện mạo: món (`itemKey` trong catalog wearables) và biến thể màu của nó.
 * Món không có màu để chọn (thân) bỏ `variant`.
 */
export const LookPart = named(
  "LookPart",
  z.object({ itemKey: StaticKey, variant: LookVariant.optional() }),
  "Một phần diện mạo: món và biến thể màu.",
);
/** Kiểu của {@link LookPart}. */
export type LookPart = z.infer<typeof LookPart>;

/**
 * Diện mạo avatar (spec/13 mục 6): mỗi lớp (xem {@link LOOK_LAYERS}) là một món trong catalog wearables
 * (`packages/core/src/catalog/wearables.ts`). `hair` và `accessory` là null khi không có.
 */
export const Look = named(
  "Look",
  z.object({
    v: z.literal(1),
    body: LookPart,
    hair: LookPart.nullable(),
    outfit: LookPart,
    accessory: LookPart.nullable(),
  }),
  "Diện mạo avatar: món và biến thể màu cho từng lớp.",
);
/** Kiểu của {@link Look}. */
export type Look = z.infer<typeof Look>;

/**
 * Trạng thái hiện diện của một user: `state` kèm `activity` nếu có (ví dụ đang `focusing`).
 * Dùng trong `space:snapshot`, `presence:changed` và REST.
 */
export const Presence = named(
  "Presence",
  z.object({ state: PresenceState, activity: Activity.nullable() }),
  "Trạng thái của user: online/away/busy/offline kèm activity nếu có.",
);
/** Kiểu của {@link Presence}. */
export type Presence = z.infer<typeof Presence>;

// ---------- Lỗi, phân trang ----------

/**
 * Hình dạng lỗi chung của mọi endpoint REST: `{ error: { code, message, details?, requestId?, retryAfterMs? } }`.
 * `message` là câu tiếng Việt cho người dùng; `details` là chi tiết máy đọc được (ví dụ lỗi zod theo trường).
 */
export const ErrorBody = named(
  "ErrorBody",
  z.object({
    error: z.object({
      code: ErrorCode,
      /** Câu tiếng Việt để hiện cho người dùng nếu client không tự dịch mã lỗi. */
      message: z.string(),
      /** Chi tiết máy đọc được, ví dụ lỗi zod theo trường. */
      details: z.record(z.string(), z.unknown()).optional(),
      requestId: z.string().optional(),
      retryAfterMs: z.int().nonnegative().optional(),
    }),
  }),
  "Hình dạng lỗi chung của mọi endpoint REST.",
);
/** Kiểu của {@link ErrorBody}. */
export type ErrorBody = z.infer<typeof ErrorBody>;

/** Cursor mờ (opaque) do server cấp cho phân trang; client chỉ gửi lại nguyên văn. */
export const Cursor = z.string().min(1).max(512);
/** Tham số phân trang theo cursor cho query string REST: `cursor` (tuỳ chọn) và `limit` (1–100, mặc định 20). */
export const CursorQuery = z.object({
  cursor: Cursor.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/**
 * Dựng schema một trang kết quả phân trang theo cursor: `{ items, nextCursor }`.
 * `nextCursor = null` nghĩa là hết dữ liệu.
 */
export function page<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), nextCursor: Cursor.nullable() });
}

// ---------- Thực thể nhỏ dùng ở cả realtime và REST ----------

/**
 * Thông tin rút gọn của một user để hiện tên và ảnh (`userId`, `handle`, `displayName`, `photoKey`).
 * Dùng ở cả realtime và REST.
 */
export const UserSummary = named(
  "UserSummary",
  z.object({
    userId: Id,
    handle: Handle,
    displayName: DisplayName,
    photoKey: PhotoKey.nullable(),
  }),
);
/** Kiểu của {@link UserSummary}. */
export type UserSummary = z.infer<typeof UserSummary>;

/**
 * Nhịp chung đang chạy của một zone (ZoneRhythm): server giữ mốc `startedAt`, ai muốn thì nhập (`participantIds`).
 * Client tự tính pha từ `startedAt`; `phase`/`phaseEndsAt` chỉ để tiện hiển thị. Gửi trong `rhythm:state`, `zone:entered.context`, `space:snapshot`.
 */
export const ZoneRhythm = named(
  "ZoneRhythm",
  z.object({
    zoneId: Id,
    rhythm: ZoneRhythmKind,
    startedAt: EpochMs,
    startedBy: Id,
    phase: RhythmPhase,
    phaseEndsAt: EpochMs,
    participantIds: z.array(Id),
  }),
);
/** Kiểu của {@link ZoneRhythm}. */
export type ZoneRhythm = z.infer<typeof ZoneRhythm>;

/**
 * Trạng thái thay đổi được của một SpaceItem có công dụng, phân biệt theo `function`.
 * Client đổi radio/máy chiếu bằng `item:set_state`; world báo cho cả xóm bằng `item:state_changed`. `shelf` và `mascot` do server cập nhật.
 */
export const ItemState = named(
  "ItemState",
  z.discriminatedUnion("function", [
    z.object({
      function: z.literal("radio"),
      playing: z.boolean(),
      stationKey: StaticKey,
      /** Mốc server bắt đầu phát, để mọi client đồng bộ vị trí bài. */
      startedAt: EpochMs.nullable(),
      volume: z.int().min(0).max(100),
    }),
    z.object({
      function: z.literal("projector"),
      /** File PDF đang chiếu (kệ cấp 3) hoặc null. */
      fileId: Id.nullable(),
      page: z.int().min(1).nullable(),
      /** User đang chia sẻ màn hình lên máy chiếu. */
      sharingUserId: Id.nullable(),
    }),
    z.object({
      function: z.literal("recorder"),
      recording: z.boolean(),
      startedAt: EpochMs.nullable(),
    }),
    z.object({
      function: z.literal("mascot"),
      mood: z.enum(["sleepy", "calm", "happy", "excited"]),
    }),
    z.object({
      function: z.literal("shelf"),
      level: z.int().min(1).max(3),
      fileCount: z.int().nonnegative(),
    }),
  ]),
  "Trạng thái thay đổi được của SpaceItem có công dụng (radio, máy chiếu, máy quay, linh vật, kệ).",
);
/** Kiểu của {@link ItemState}. */
export type ItemState = z.infer<typeof ItemState>;

/**
 * Một đồ vật đã đặt (hoặc đang cất trong kho xóm) trên bản đồ của một xóm (SpaceItem).
 * Gồm cả đồ có sẵn từ template (`builtin: true`) và đồ mua. Dùng chung cho realtime và REST.
 */
export const SpaceItem = named(
  "SpaceItem",
  z.object({
    spaceItemId: Id,
    itemKey: StaticKey,
    function: ItemFunction.nullable(),
    /** null khi đồ đang nằm trong kho của xóm (stored = true). */
    tx: Tile.nullable(),
    ty: Tile.nullable(),
    /** Hướng mặt trước của đồ vật (góc nhìn 3/4). */
    dir: Dir,
    zoneId: Id.nullable(),
    stored: z.boolean(),
    /** Cấp nâng của đồ (kệ tài liệu 1–3); món không nâng được luôn là 1. */
    level: z.int().min(1).max(3),
    builtin: z.boolean(),
    placedBy: Id.nullable(),
    state: ItemState.nullable(),
  }),
);
/** Kiểu của {@link SpaceItem}. */
export type SpaceItem = z.infer<typeof SpaceItem>;

/** Cài đặt riêng của một zone trong một xóm: tên hiển thị (`name`), `privacy`, `mode`, gắn với object Tiled qua `mapKey`. */
export const ZoneSettings = z.object({
  zoneId: Id,
  /** Khoá object Tiled `zone:<mapKey>`. */
  mapKey: MapKey,
  name: z.string().trim().min(1).max(40),
  privacy: ZonePrivacy,
  mode: ZoneMode,
});

/** Số dư của một ví: chủ (`owner`, `ownerId`), loại tiền (`currency`) và `balance` hiện tại. */
export const WalletBalance = named(
  "WalletBalance",
  z.object({ owner: WalletOwner, ownerId: Id, currency: Currency, balance: z.int() }),
);
/** Kiểu của {@link WalletBalance}. */
export type WalletBalance = z.output<typeof WalletBalance>;

/** Nội dung một tin chat: đã cắt khoảng trắng hai đầu, 1–2000 ký tự. */
export const ChatText = z.string().trim().min(1).max(2000);
/** Tên phòng LiveKit (MediaRoom): `space-{spaceId}` (proximity) hoặc `zone-{zoneId}`. */
export const MediaRoomName = z.string().regex(/^(space|zone)-[0-9a-f-]{36}$/);

/**
 * Kiểu dùng chung cho realtime, BusEvent và REST.
 * Tên theo spec/00-glossary.md. Mọi schema có tên công khai đều đăng ký vào `contractRegistry`
 * để generator (scripts/gen-contracts.ts) xuất ra contracts/.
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
  WALLET_OWNERS,
  ZONE_MODES,
  ZONE_PRIVACIES,
} from "./enums.ts";

export type ContractMeta = { id: string; description?: string };
/** Registry riêng (không dùng z.globalRegistry) để contracts/ chỉ chứa schema của Xóm. */
export const contractRegistry = z.registry<ContractMeta>();

/** Đăng ký schema với tên công khai (tên component trong OpenAPI/AsyncAPI, tên file JSON Schema). */
export function named<T extends z.ZodType>(id: string, schema: T, description?: string): T {
  contractRegistry.add(schema, description ? { id, description } : { id });
  return schema;
}

// ---------- ID, thời gian, toạ độ ----------

/** UUIDv7 dạng chuỗi. Trường tham chiếu đặt tên `<entity>Id`. */
export const Id = z.uuid({ version: "v7" });
export type Id = z.infer<typeof Id>;

/** REST: ISO 8601 UTC, ví dụ `2026-10-17T08:30:00.000Z`. */
export const IsoDateTime = z.iso.datetime();
/** Ngày lịch `YYYY-MM-DD` (theo Asia/Ho_Chi_Minh khi nói về "ngày"). */
export const IsoDate = z.iso.date();
/** Realtime: epoch ms theo giờ server. */
export const EpochMs = z.int().nonnegative();

/** Pixel thế giới, số nguyên. 1 ô = 32 px. */
export const Px = z.int().min(0).max(1_000_000);
/** Toạ độ ô. */
export const Tile = z.int().min(0).max(10_000);
export const TILE_PX = 32;

/** Khoá tĩnh (catalog, template, area, zone trong Tiled…): snake_case, ổn định mãi mãi. */
export const StaticKey = z
  .string()
  .regex(/^[a-z][a-z0-9_]*$/)
  .max(64);
/** Khoá trong Tiled (`area:<key>`, `zone:<key>`): kebab-case. */
export const MapKey = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(64);
/** `@handle`: chữ thường, số, `_`, `.`; 3–30 ký tự (đề xuất). Không gồm ký tự `@`. */
export const Handle = z.string().regex(/^[a-z0-9_.]{3,30}$/);
export const DisplayName = z.string().trim().min(1).max(50);
/** Khoá object trong R2 của ảnh đại diện. */
export const PhotoKey = z.string().min(1).max(256);
export const Slug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .min(3)
  .max(40);
/** Khoá emote, ví dụ `wave`, `heart`, `laugh`. Danh sách do 02-domain/13-avatar quy định. */
export const EmoteKey = StaticKey;
/** Emoji của Reaction (một cụm emoji, tối đa 16 byte). */
export const ReactionEmoji = z.string().min(1).max(16);
export const Url = z.url();

// ---------- enum zod ----------

export const Dir = z.enum(DIRS);
export const Role = z.enum(ROLES);
export const ZonePrivacy = z.enum(ZONE_PRIVACIES);
export const ZoneMode = z.enum(ZONE_MODES);
export const PresenceState = z.enum(PRESENCE_STATES);
export const Activity = z.enum(ACTIVITIES);
export const Currency = z.enum(CURRENCIES);
export const WalletOwner = z.enum(WALLET_OWNERS);
export const LedgerReason = z.enum(LEDGER_REASONS);
export const Rhythm = z.enum(RHYTHMS);
/** Nhịp chung chỉ nhận `25_5` hoặc `50_10` (không có `free`). */
export const ZoneRhythmKind = z.enum(["25_5", "50_10"]);
export const RhythmPhase = z.enum(RHYTHM_PHASES);
export const ChatChannel = z.enum(CHAT_CHANNELS);
export const ItemKind = z.enum(ITEM_KINDS);
export const ItemFunction = z.enum(ITEM_FUNCTIONS);
export const ErrorCode = named("ErrorCode", z.enum(ERROR_CODES), "Mã lỗi chung cho REST và realtime.");

// ---------- Look, Presence ----------

/**
 * Diện mạo: mỗi lớp (LOOK_LAYERS) là một khoá trong catalog wearables (packages/core/src/catalog/wearables.ts).
 * `accessory` có thể null (không đeo gì).
 */
export const Look = named(
  "Look",
  z.object({
    body: StaticKey,
    skin: StaticKey,
    eyes: StaticKey,
    hair: StaticKey,
    top: StaticKey,
    bottom: StaticKey,
    shoes: StaticKey,
    accessory: StaticKey.nullable(),
  }),
  "Diện mạo avatar: khoá catalog cho từng lớp.",
);
export type Look = z.infer<typeof Look>;

export const Presence = named(
  "Presence",
  z.object({ state: PresenceState, activity: Activity.nullable() }),
  "Trạng thái của user: online/away/busy/offline kèm activity nếu có.",
);
export type Presence = z.infer<typeof Presence>;

// ---------- Lỗi, phân trang ----------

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
export type ErrorBody = z.infer<typeof ErrorBody>;

/** Cursor mờ (opaque) do server cấp. */
export const Cursor = z.string().min(1).max(512);
export const CursorQuery = z.object({
  cursor: Cursor.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** Trang kết quả theo cursor. `nextCursor = null` nghĩa là hết. */
export function page<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), nextCursor: Cursor.nullable() });
}

// ---------- Thực thể nhỏ dùng ở cả realtime và REST ----------

/** Thông tin rút gọn của một user để hiện tên, ảnh. */
export const UserSummary = named(
  "UserSummary",
  z.object({
    userId: Id,
    handle: Handle,
    displayName: DisplayName,
    photoKey: PhotoKey.nullable(),
  }),
);
export type UserSummary = z.infer<typeof UserSummary>;

/** Nhịp chung của một zone. Client tự tính pha từ `startedAt`; `phase`/`phaseEndsAt` để tiện hiển thị. */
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
export type ZoneRhythm = z.infer<typeof ZoneRhythm>;

/** Trạng thái riêng của đồ vật có công dụng, phân biệt theo `function`. */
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
export type ItemState = z.infer<typeof ItemState>;

/** Đồ vật đã đặt trong space (realtime dùng `t`, REST dùng cùng hình dạng). */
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
export type SpaceItem = z.infer<typeof SpaceItem>;

export const ZoneSettings = z.object({
  zoneId: Id,
  /** Khoá object Tiled `zone:<mapKey>`. */
  mapKey: MapKey,
  name: z.string().trim().min(1).max(40),
  privacy: ZonePrivacy,
  mode: ZoneMode,
});

export const WalletBalance = named(
  "WalletBalance",
  z.object({ owner: WalletOwner, ownerId: Id, currency: Currency, balance: z.int() }),
);

export const ChatText = z.string().trim().min(1).max(2000);
export const MediaRoomName = z.string().regex(/^(space|zone)-[0-9a-f-]{36}$/);

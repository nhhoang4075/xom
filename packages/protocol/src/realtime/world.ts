/** Vào space, snapshot, di chuyển, delta, camera, presence, emote. Xem spec/04-realtime.md §3, §6, §7. */
import { z } from "zod";
import { AREA_STATES, ZOOM_LEVELS } from "#src/enums.ts";
import {
  Dir,
  DisplayName,
  EmoteKey,
  EpochMs,
  Handle,
  Id,
  Look,
  MapKey,
  Presence,
  PresenceState,
  Px,
  Rhythm,
  Role,
  SpaceItem,
  Tile,
  ZoneMode,
  ZonePrivacy,
  ZoneRhythm,
} from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { defineMessage, perSecond } from "./define.ts";

/** Số ngắn (0–65535) world gán cho mỗi avatar khi vào xóm, dùng trong `avatars:delta` thay cho UUID cho gọn. Chỉ được tái dùng sau khi avatar rời. */
export const ShortId = z.int().min(0).max(65_535);

/** Avatar của một user trong xóm (nhân vật trên bản đồ): vị trí pixel, hướng, diện mạo, presence và zone hiện tại. Có trong `space:snapshot` và `avatar:joined`. */
export const Avatar = named(
  "Avatar",
  z.object({
    userId: Id,
    shortId: ShortId,
    handle: Handle,
    displayName: DisplayName,
    look: Look,
    x: Px,
    y: Px,
    dir: Dir,
    moving: z.boolean(),
    presence: Presence,
    zoneId: Id.nullable(),
  }),
  "Avatar của một user trong space, như trong space:snapshot và avatar:joined.",
);
/** Kiểu của {@link Avatar}. */
export type Avatar = z.infer<typeof Avatar>;

/** Trạng thái hiện tại của một zone: cài đặt (`privacy`, `mode`), khoá phòng (`locked`, `lockedBy`), nhịp chung và sự kiện đang diễn ra. Có trong `space:snapshot`. */
export const ZoneState = named(
  "ZoneState",
  z.object({
    zoneId: Id,
    mapKey: MapKey,
    name: z.string().min(1).max(40),
    privacy: ZonePrivacy,
    mode: ZoneMode,
    locked: z.boolean(),
    lockedBy: Id.nullable(),
    zoneRhythm: ZoneRhythm.nullable(),
    /** Sự kiện đang diễn ra ở zone (biển trên bản đồ). */
    activeMeetupId: Id.nullable(),
  }),
  "Trạng thái hiện tại của một zone trong space.",
);

/** Thông tin rút gọn của một sự kiện (Meetup): tiêu đề, zone, chủ trì, giờ bắt đầu/kết thúc (epoch ms). Dùng trong `meetup:starting`, `meetup:started`, `zone:entered.context`. */
export const MeetupBrief = named(
  "MeetupBrief",
  z.object({
    meetupId: Id,
    title: z.string().min(1).max(120),
    zoneId: Id.nullable(),
    hostId: Id,
    startsAt: EpochMs,
    endsAt: EpochMs,
  }),
);

/** Thông tin rút gọn của phiên tập trung đang chạy: nhịp, mốc bắt đầu, nhịp chung đang theo (nếu có) và lúc hỏi thăm kế tiếp. Có trong `space:snapshot.self` và `focus:started`. */
export const FocusSessionBrief = named(
  "FocusSessionBrief",
  z.object({
    focusSessionId: Id,
    rhythm: Rhythm,
    startedAt: EpochMs,
    /** Đang theo nhịp chung của zone này, nếu có. */
    zoneRhythmZoneId: Id.nullable(),
    nextCheckAt: EpochMs,
  }),
);

// ---------- vào / rời space ----------

/**
 * Message đầu tiên sau khi mở connection: xin vào một xóm kèm phiên bản giao thức.
 * Hướng: client → world.
 * Gửi: client, trong 10 giây đầu (đề xuất). Nhận: world kiểm tra token, version, quyền rồi trả `space:snapshot`. Sai version thì `message:rejected` (`protocol_mismatch`). Spec/04 §2.
 */
export const SpaceJoin = defineMessage(
  "space:join",
  {
    spaceId: Id,
    protocolVersion: z.int().positive(),
    /** Phiên bản build của client, để log. */
    clientVersion: z.string().max(40).optional(),
  },
  {
    direction: "c2s",
    summary: "Message đầu tiên sau khi mở connection. Server trả space:snapshot.",
    rate: { max: 2, perMs: 10_000 },
  },
);

/**
 * Rời xóm chủ động (không giữ chỗ trong thời gian ân hạn).
 * Hướng: client → world.
 * Gửi: client (hoặc khi đóng tab). Nhận: world, phát `avatar:left` ngay rồi đóng connection với reason `normal`.
 */
export const SpaceLeave = defineMessage(
  "space:leave",
  {},
  {
    direction: "c2s",
    summary:
      "Rời space chủ động (không giữ chỗ trong thời gian ân hạn). Server đóng connection với reason normal.",
    rate: perSecond(1),
  },
);

/**
 * Toàn bộ trạng thái xóm gửi một lần: avatar, zone, khu, đồ vật, sự kiện đang diễn ra và thông tin của chính mình.
 * Hướng: world → client.
 * Gửi: world, khi join, khi nối lại và khi dịch chuyển xa. Nhận: người vừa join. Client xoá trạng thái cũ và input `avatar:move` chưa xác nhận. Spec/04 §2.
 */
export const SpaceSnapshot = defineMessage(
  "space:snapshot",
  {
    spaceId: Id,
    tick: z.int().nonnegative(),
    t: EpochMs,
    protocolVersion: z.int().positive(),
    self: z.object({
      userId: Id,
      shortId: ShortId,
      role: Role,
      /** true nếu nối lại trong thời gian ân hạn: giữ vị trí, zone, phiên tập trung. */
      resumed: z.boolean(),
      /** Seq cuối của avatar:move server đã xử lý (0 nếu connection mới). */
      lastSeq: z.int().nonnegative(),
      focusSession: FocusSessionBrief.nullable(),
    }),
    spaceLevel: z.int().min(1).max(4),
    avatars: z.array(Avatar),
    zones: z.array(ZoneState),
    areas: z.array(z.object({ areaKey: MapKey, state: z.enum(AREA_STATES) })),
    spaceItems: z.array(SpaceItem),
    activeMeetups: z.array(MeetupBrief),
  },
  {
    direction: "s2c",
    summary: "Toàn bộ trạng thái space, gửi khi vào, khi nối lại và khi dịch chuyển xa.",
    audience: "người vừa join",
  },
);

// ---------- di chuyển ----------

/**
 * Ý định di chuyển: hướng (`dx`, `dy`) và số thứ tự `seq`; client không bao giờ gửi toạ độ.
 * Client gửi khi hướng đổi (bắt đầu, đổi hướng, dừng) và lặp lại khi đang đi, tối đa 20 lần/giây.
 * Hướng: client → world.
 * Nhận: world, tự tính vị trí theo tốc độ cố định và va chạm rồi báo bằng `avatars:delta`. Không cần ack (đã có `seq`). Spec/04 §3.
 */
export const AvatarMove = defineMessage(
  "avatar:move",
  {
    /** Tăng dần trong một connection, bắt đầu từ 1. */
    seq: z.int().positive(),
    /** -1, 0, 1 theo trục x/y. dx = dy = 0 nghĩa là dừng. */
    dx: z.int().min(-1).max(1),
    dy: z.int().min(-1).max(1),
    /** Hướng mặt khi dừng hoặc quay tại chỗ; bỏ trống thì server suy ra từ dx, dy. */
    dir: Dir.optional(),
  },
  { direction: "c2s", summary: "Ý định di chuyển (hướng + seq). Tối đa 20 lần/giây.", rate: perSecond(20) },
);

/**
 * Một avatar trong delta, dạng mảng cho gọn: `[shortId, x, y, state, seq]`.
 * `state`: bit 0–1 = chỉ số hướng theo {@link DIRS} (down=0, left=1, right=2, up=3); bit 2 = đang đi.
 * `seq`: `avatar:move` cuối đã xử lý của avatar đó (client dùng để reconcile avatar của mình).
 */
export const DeltaAvatar = z.tuple([ShortId, Px, Px, z.int().min(0).max(15), z.int().nonnegative()]);
/** Avatar ở xa (giai đoạn 2, LOD): `[shortId, qx, qy, state]`, toạ độ làm tròn theo 1/4 ô: `qx = round(x / 8)`. */
export const DeltaFarAvatar = z.tuple([ShortId, z.int().min(0), z.int().min(0), z.int().min(0).max(15)]);

/**
 * Vị trí các avatar thay đổi, gộp mỗi tick (15 lần/giây); chỉ chứa avatar có thay đổi.
 * Hướng: world → client.
 * Gửi: world mỗi tick. Nhận: cả xóm (giai đoạn 1) hoặc từng connection theo khung nhìn (giai đoạn 2, LOD). Đường nóng, được phép encode với `validate: false`. Spec/04 §3.
 */
export const AvatarsDelta = defineMessage(
  "avatars:delta",
  {
    tick: z.int().nonnegative(),
    t: EpochMs,
    /** Avatar có thay đổi trong tick này (chính xác tới pixel). */
    avatars: z.array(DeltaAvatar),
    /** Chỉ có ở giai đoạn 2: avatar ngoài khung nhìn, gửi mỗi 3 tick. */
    farAvatars: z.array(DeltaFarAvatar).optional(),
  },
  {
    direction: "s2c",
    summary: "Vị trí gộp mỗi tick (15 Hz). Chỉ chứa avatar thay đổi.",
    rate: perSecond(15),
    audience: "cả space (giai đoạn 1) hoặc từng connection (giai đoạn 2)",
  },
);

/**
 * Một avatar vừa vào xóm.
 * Hướng: world → client.
 * Gửi: world. Nhận: cả xóm.
 */
export const AvatarJoined = defineMessage(
  "avatar:joined",
  { avatar: Avatar, t: EpochMs },
  { direction: "s2c", summary: "Một avatar vừa vào space.", audience: "cả space" },
);

/**
 * Một avatar rời xóm (đóng tab, hết ân hạn, bị mời ra).
 * Hướng: world → client.
 * Gửi: world. Nhận: cả xóm.
 */
export const AvatarLeft = defineMessage(
  "avatar:left",
  { userId: Id, shortId: ShortId, t: EpochMs },
  {
    direction: "s2c",
    summary: "Một avatar rời space (đóng tab, hết thời gian ân hạn, bị mời ra).",
    audience: "cả space",
  },
);

/**
 * User đổi diện mạo (qua REST `PUT /v1/me/look`).
 * Hướng: world → client.
 * Gửi: world, khi nhận BusEvent `look.changed`. Nhận: cả xóm.
 */
export const AvatarLookChanged = defineMessage(
  "avatar:look_changed",
  { userId: Id, look: Look, t: EpochMs },
  { direction: "s2c", summary: "User đổi diện mạo (qua REST PUT /v1/me/look).", audience: "cả space" },
);

/**
 * Khung camera của client tính bằng ô (giai đoạn 2, LOD) để world chỉ gửi avatar trong tầm nhìn.
 * Hướng: client → world.
 * Gửi: client khi kéo, zoom, đổi cỡ cửa sổ (tối đa 4 lần/giây). Nhận: world. Không cần ack.
 */
export const CameraView = defineMessage(
  "camera:view",
  {
    /** Khung nhìn tính bằng ô. */
    tx: Tile,
    ty: Tile,
    tw: z.int().min(1).max(1000),
    th: z.int().min(1).max(1000),
    zoomLevel: z.enum(ZOOM_LEVELS),
  },
  {
    direction: "c2s",
    summary: "Khung camera của client (giai đoạn 2, LOD). Gửi khi kéo, zoom, đổi cỡ cửa sổ.",
    rate: perSecond(4),
  },
);

// ---------- presence, emote ----------

/**
 * Tự đặt trạng thái hiện diện: `busy` (không làm phiền), `away` (client không thấy thao tác hơn 10 phút), `online`. Không được gửi `offline`.
 * Hướng: client → world.
 * Gửi: client. Nhận: world, phát `presence:changed`.
 */
export const PresenceSet = defineMessage(
  "presence:set",
  {
    /** `offline` không được gửi; server tự đặt khi mất kết nối. */
    state: PresenceState.exclude(["offline"]),
  },
  {
    direction: "c2s",
    summary:
      "Tự đặt trạng thái: busy (không làm phiền), away (client không thấy thao tác > 10 phút), online.",
    rate: perSecond(1),
  },
);

/**
 * Trạng thái hoặc activity của một user đổi (gộp theo tick).
 * Hướng: world → client.
 * Gửi: world. Nhận: cả xóm, tuỳ cài đặt riêng tư của user.
 */
export const PresenceChanged = defineMessage(
  "presence:changed",
  { userId: Id, presence: Presence, t: EpochMs },
  {
    direction: "s2c",
    summary: "Trạng thái hoặc activity của một user đổi (gộp theo tick).",
    audience: "cả space (theo cài đặt riêng tư của user)",
  },
);

/**
 * Bật một biểu cảm (Emote) hiện vài giây trên đầu avatar.
 * Hướng: client → world.
 * Gửi: client (tối đa 3 lần/3 giây). Nhận: world, phát `emote:shown`.
 */
export const EmoteSend = defineMessage(
  "emote:send",
  { emoteKey: EmoteKey },
  { direction: "c2s", summary: "Bật một biểu cảm trên đầu avatar.", rate: { max: 3, perMs: 3000 } },
);

/**
 * Một avatar vừa bật biểu cảm.
 * Hướng: world → client.
 * Gửi: world. Nhận: cả xóm.
 */
export const EmoteShown = defineMessage(
  "emote:shown",
  { userId: Id, emoteKey: EmoteKey, t: EpochMs },
  { direction: "s2c", summary: "Một avatar vừa bật biểu cảm.", audience: "cả space" },
);

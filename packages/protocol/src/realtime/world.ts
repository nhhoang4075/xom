/** Vào space, snapshot, di chuyển, delta, camera, presence, emote. Xem spec/04-realtime.md §3, §6, §7. */
import { z } from "zod";
import {
  Dir,
  DisplayName,
  EmoteKey,
  EpochMs,
  Handle,
  Id,
  Look,
  MapKey,
  named,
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
} from "#src/common.ts";
import { AREA_STATES, ZOOM_LEVELS } from "#src/enums.ts";
import { defineMessage, perSecond } from "./define.ts";

/** Số ngắn (0–65535) world gán cho mỗi avatar khi vào space, dùng trong avatars:delta thay cho UUID. Chỉ tái dùng sau khi avatar rời. */
export const ShortId = z.int().min(0).max(65_535);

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
export type Avatar = z.infer<typeof Avatar>;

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
 * Ý định di chuyển. Client gửi khi hướng đổi (bắt đầu, đổi hướng, dừng) và lặp lại tối đa 20 lần/giây khi đang đi.
 * Server tự tính vị trí theo tốc độ cố định và va chạm; không bao giờ nhận toạ độ từ client.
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
 * `state`: bit 0–1 = chỉ số hướng theo DIRS (down=0, left=1, right=2, up=3); bit 2 = đang đi.
 * `seq`: avatar:move cuối đã xử lý của avatar đó (client dùng để reconcile avatar của mình).
 */
export const DeltaAvatar = z.tuple([ShortId, Px, Px, z.int().min(0).max(15), z.int().nonnegative()]);
/**
 * Avatar ở xa (giai đoạn 2, LOD): `[shortId, qx, qy, state]`, toạ độ làm tròn 1/4 ô: qx = round(x / 8).
 */
export const DeltaFarAvatar = z.tuple([ShortId, z.int().min(0), z.int().min(0), z.int().min(0).max(15)]);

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

export const AvatarJoined = defineMessage(
  "avatar:joined",
  { avatar: Avatar, t: EpochMs },
  { direction: "s2c", summary: "Một avatar vừa vào space.", audience: "cả space" },
);

export const AvatarLeft = defineMessage(
  "avatar:left",
  { userId: Id, shortId: ShortId, t: EpochMs },
  {
    direction: "s2c",
    summary: "Một avatar rời space (đóng tab, hết thời gian ân hạn, bị mời ra).",
    audience: "cả space",
  },
);

export const AvatarLookChanged = defineMessage(
  "avatar:look_changed",
  { userId: Id, look: Look, t: EpochMs },
  { direction: "s2c", summary: "User đổi diện mạo (qua REST PUT /v1/me/look).", audience: "cả space" },
);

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

export const PresenceChanged = defineMessage(
  "presence:changed",
  { userId: Id, presence: Presence, t: EpochMs },
  {
    direction: "s2c",
    summary: "Trạng thái hoặc activity của một user đổi (gộp theo tick).",
    audience: "cả space (theo cài đặt riêng tư của user)",
  },
);

export const EmoteSend = defineMessage(
  "emote:send",
  { emoteKey: EmoteKey },
  { direction: "c2s", summary: "Bật một biểu cảm trên đầu avatar.", rate: { max: 3, perMs: 3000 } },
);

export const EmoteShown = defineMessage(
  "emote:shown",
  { userId: Id, emoteKey: EmoteKey, t: EpochMs },
  { direction: "s2c", summary: "Một avatar vừa bật biểu cảm.", audience: "cả space" },
);

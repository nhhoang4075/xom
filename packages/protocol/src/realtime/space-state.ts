/** Đồ vật, area, nhiệm vụ, ví, tài liệu, sự kiện, cảm ơn, thông báo. Xem spec/04-realtime.md §11. */
import { z } from "zod";
import { FILE_CHANGES, NOTIFICATION_KINDS } from "#src/enums.ts";
import {
  Currency,
  Dir,
  EpochMs,
  Id,
  ItemState,
  LedgerReason,
  MapKey,
  SpaceItem,
  Tile,
  WalletOwner,
} from "#src/primitives.ts";
import { ClientMsgId, defineMessage } from "./define.ts";
import { MeetupBrief } from "./world.ts";

// ---------- đồ vật ----------

/**
 * Một SpaceItem mới xuất hiện trên bản đồ (mua xong, lấy từ kho ra).
 * Hướng: world → client.
 * Gửi: world, khi nhận BusEvent `item.purchased`. Nhận: cả xóm.
 */
export const ItemPlaced = defineMessage(
  "item:placed",
  { spaceItem: SpaceItem, t: EpochMs },
  {
    direction: "s2c",
    summary: "Một SpaceItem mới xuất hiện (mua xong, lấy từ kho ra).",
    audience: "cả space",
  },
);

/**
 * Một SpaceItem đổi chỗ (Owner/Admin dời qua REST).
 * Hướng: world → client.
 * Gửi: world, khi nhận BusEvent `item.moved` (đồng thời cập nhật va chạm của `SpaceSim`). Nhận: cả xóm.
 */
export const ItemMoved = defineMessage(
  "item:moved",
  { spaceItemId: Id, tx: Tile, ty: Tile, dir: Dir, zoneId: Id.nullable(), t: EpochMs },
  { direction: "s2c", summary: "Một SpaceItem đổi chỗ (Owner/Admin dời qua REST).", audience: "cả space" },
);

/**
 * Một SpaceItem bị cất vào kho hoặc xoá khỏi bản đồ.
 * Hướng: world → client.
 * Gửi: world, khi nhận BusEvent `item.removed`. Nhận: cả xóm.
 */
export const ItemRemoved = defineMessage(
  "item:removed",
  { spaceItemId: Id, t: EpochMs },
  { direction: "s2c", summary: "Một SpaceItem bị cất hoặc xoá khỏi bản đồ.", audience: "cả space" },
);

/**
 * Đổi trạng thái đồ vật có công dụng (bật/tắt radio, đổi trang PDF trên máy chiếu…). Phải đứng gần hoặc cùng zone (đề xuất).
 * Hướng: client → world.
 * Gửi: client; cần ack. Nhận: world, lưu trạng thái tạm ở Redis rồi phát `item:state_changed`.
 */
export const ItemSetState = defineMessage(
  "item:set_state",
  { clientMsgId: ClientMsgId, spaceItemId: Id, state: ItemState },
  {
    direction: "c2s",
    summary:
      "Đổi trạng thái đồ vật có công dụng (bật/tắt radio, đổi trang PDF trên máy chiếu…). Phải đứng gần hoặc cùng zone (đề xuất).",
    ack: true,
    rate: { max: 2, perMs: 1000 },
  },
);

/**
 * Trạng thái đồ vật đổi (radio phát bài, máy chiếu sang trang, linh vật đổi tâm trạng, kệ được nâng cấp).
 * Hướng: world → client.
 * Gửi: world (sau `item:set_state` hoặc BusEvent `item.upgraded`). Nhận: cả xóm.
 */
export const ItemStateChanged = defineMessage(
  "item:state_changed",
  { spaceItemId: Id, state: ItemState, byUserId: Id.nullable(), t: EpochMs },
  {
    direction: "s2c",
    summary:
      "Trạng thái đồ vật đổi (radio phát bài, máy chiếu sang trang, linh vật đổi tâm trạng, kệ được nâng cấp).",
    audience: "cả space",
  },
);

// ---------- area, nhiệm vụ, cấp xóm ----------

/**
 * Một khu (Area) vừa mở khoá: bỏ tường chặn, bỏ phủ công trường, bắn pháo hoa.
 * Hướng: world → client.
 * Gửi: world, khi nhận BusEvent `area.unlocked` từ worker (và nạp lại va chạm). Nhận: cả xóm.
 */
export const AreaUnlocked = defineMessage(
  "area:unlocked",
  { areaKey: MapKey, questId: Id.nullable(), t: EpochMs },
  {
    direction: "s2c",
    summary: "Một area vừa mở khoá: bỏ tường chặn, bỏ phủ công trường, bắn pháo hoa.",
    audience: "cả space",
  },
);

/**
 * Tiến độ nhiệm vụ hoặc công trình đổi (`progress` so với `target`). Gộp tối đa 1 lần/5 giây mỗi quest (đề xuất).
 * Hướng: world → client.
 * Gửi: world, khi nhận BusEvent `quest.progressed`. Nhận: scope user = user đó; scope space = cả xóm.
 */
export const QuestProgressed = defineMessage(
  "quest:progressed",
  {
    questId: Id,
    /** Tiến độ theo từng tiêu chí, ví dụ { coins: 1200, focus_minutes: 1800 }. */
    progress: z.record(z.string(), z.number()),
    target: z.record(z.string(), z.number()),
    completed: z.boolean(),
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary: "Tiến độ nhiệm vụ/công trình đổi. Gộp tối đa 1 lần/5 giây mỗi quest (đề xuất).",
    rate: { max: 1, perMs: 5000 },
    audience: "scope user: user đó; space: cả space",
  },
);

/**
 * Cấp xóm (SpaceLevel, 1–4) tăng.
 * Hướng: world → client.
 * Gửi: world, khi nhận BusEvent `space.level_changed`. Nhận: cả xóm.
 */
export const SpaceLevelChanged = defineMessage(
  "space:level_changed",
  { spaceLevel: z.int().min(1).max(4), t: EpochMs },
  { direction: "s2c", summary: "Cấp xóm tăng.", audience: "cả space" },
);

// ---------- ví ----------

/**
 * Số dư ví đổi (kèm `delta`, lý do và dòng sổ gây ra).
 * Hướng: world → client.
 * Gửi: world, khi nhận BusEvent `wallet.changed` (từ api hoặc worker). Nhận: ví user = chỉ user đó; quỹ xóm = cả xóm.
 */
export const WalletChanged = defineMessage(
  "wallet:changed",
  {
    owner: WalletOwner,
    ownerId: Id,
    currency: Currency,
    balance: z.int(),
    delta: z.int(),
    reason: LedgerReason,
    ledgerEntryId: Id,
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary: "Số dư ví đổi. Ví user: chỉ user đó. Quỹ xóm: cả space.",
    audience: "user đó hoặc cả space",
  },
);

// ---------- tài liệu ----------

/**
 * Tủ hoặc kệ tài liệu đổi (thêm, xoá, ghim, bỏ ghim); client tải lại danh sách qua REST.
 * Hướng: world → client.
 * Gửi: world, khi nhận BusEvent `file.added`/`removed`/`pinned`/`unpinned`. Nhận: tủ = cả xóm; kệ = người vào được zone.
 */
export const FilesChanged = defineMessage(
  "files:changed",
  {
    /** null = tủ tài liệu của space; có giá trị = kệ của zone đó. */
    zoneId: Id.nullable(),
    fileId: Id,
    change: z.enum(FILE_CHANGES),
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary: "Tủ hoặc kệ đổi (thêm, xoá, ghim, bỏ ghim). Client tải lại danh sách qua REST.",
    audience: "tủ: cả space; kệ: người vào được zone",
  },
);

// ---------- sự kiện ----------

/**
 * Nhắc sự kiện sắp bắt đầu (10 phút trước), có nút "Đi tới".
 * Hướng: world → client.
 * Gửi: world, khi nhận BusEvent `meetup.reminded`. Nhận: người trả lời yes/maybe đang online.
 */
export const MeetupStarting = defineMessage(
  "meetup:starting",
  { meetup: MeetupBrief, t: EpochMs },
  {
    direction: "s2c",
    summary: 'Nhắc 10 phút trước giờ bắt đầu, có nút "Đi tới".',
    audience: "người trả lời yes/maybe đang online",
  },
);

/**
 * Sự kiện bắt đầu: hiện biển trên bản đồ ở zone tổ chức.
 * Hướng: world → client.
 * Gửi: world, khi nhận BusEvent `meetup.started`. Nhận: cả xóm.
 */
export const MeetupStarted = defineMessage(
  "meetup:started",
  { meetup: MeetupBrief, t: EpochMs },
  { direction: "s2c", summary: "Sự kiện bắt đầu: biển trên bản đồ ở zone tổ chức.", audience: "cả space" },
);

/**
 * Sự kiện kết thúc: gỡ biển trên bản đồ.
 * Hướng: world → client.
 * Gửi: world, khi nhận BusEvent `meetup.ended`. Nhận: cả xóm.
 */
export const MeetupEnded = defineMessage(
  "meetup:ended",
  { meetupId: Id, zoneId: Id.nullable(), t: EpochMs },
  { direction: "s2c", summary: "Sự kiện kết thúc: gỡ biển.", audience: "cả space" },
);

// ---------- cảm ơn, thông báo ----------

/**
 * Cảm ơn một người (có thể kèm file). Luật hợp lệ và trần thưởng do server tính.
 * Hướng: client → world.
 * Gửi: client; cần ack (`refId` = `thanksId`). Nhận: world, phát `thanks:given` và BusEvent `thanks.sent` để worker thưởng. Tối đa 5 lần/phút.
 */
export const ThanksSend = defineMessage(
  "thanks:send",
  { clientMsgId: ClientMsgId, toUserId: Id, fileId: Id.optional() },
  {
    direction: "c2s",
    summary: "Cảm ơn một người (có thể kèm file). Luật hợp lệ và trần thưởng do server tính.",
    ack: true,
    rate: { max: 5, perMs: 60_000 },
  },
);

/**
 * Một lời cảm ơn vừa được gửi (hiệu ứng trái tim).
 * Hướng: world → client.
 * Gửi: world. Nhận: hai người và những người cùng zone.
 */
export const ThanksGiven = defineMessage(
  "thanks:given",
  { thanksId: Id, fromUserId: Id, toUserId: Id, fileId: Id.nullable(), t: EpochMs },
  {
    direction: "s2c",
    summary: "Một lời cảm ơn vừa được gửi (hiệu ứng trái tim).",
    audience: "hai người + người cùng zone",
  },
);

/**
 * Có thông báo mới cho user (chuông), kèm tổng số chưa đọc.
 * Hướng: world → client.
 * Gửi: world, khi nhận BusEvent `notification.created` từ worker. Nhận: user đó (mọi tab).
 */
export const NotificationCreated = defineMessage(
  "notification:created",
  {
    notification: z.object({
      notificationId: Id,
      kind: z.enum(NOTIFICATION_KINDS),
      /** Dữ liệu tuỳ loại, ví dụ { postId } hoặc { meetupId }. */
      data: z.record(z.string(), z.unknown()),
      t: EpochMs,
    }),
    unreadCount: z.int().nonnegative(),
  },
  { direction: "s2c", summary: "Thông báo mới cho user (chuông).", audience: "user đó (mọi tab)" },
);

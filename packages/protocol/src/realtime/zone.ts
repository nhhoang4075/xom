/** Zone: vào/ra, chặn, khoá phòng, xin vào, đổi cài đặt; media. Xem spec/04-realtime.md §8. */
import { z } from "zod";
import { EpochMs, Id, MediaRoomName, named, Url, ZoneMode, ZonePrivacy, ZoneRhythm } from "#src/common.ts";
import {
  KNOCK_OUTCOMES,
  MEDIA_REVOKE_REASONS,
  ZONE_BLOCK_REASONS,
  ZONE_ENTRY_KINDS,
  ZONE_UNLOCK_REASONS,
} from "#src/enums.ts";
import { ClientMsgId, defineMessage } from "./define.ts";
import { MeetupBrief } from "./world.ts";

export const ShelfSummary = named(
  "ShelfSummary",
  z.object({
    spaceItemId: Id,
    level: z.int().min(1).max(3),
    fileCount: z.int().nonnegative(),
    /** null = không giới hạn (cấp 3). */
    capacity: z.int().positive().nullable(),
    pinnedFileIds: z.array(Id).max(3),
  }),
  "Tóm tắt kệ tài liệu của zone, để thanh bên tự hiện khi bước vào.",
);

/** Chỉ có trong bản zone:entered gửi cho chính người vừa vào. */
export const ZoneContext = named(
  "ZoneContext",
  z.object({
    zoneRhythm: ZoneRhythm.nullable(),
    shelf: ShelfSummary.nullable(),
    activeMeetup: MeetupBrief.nullable(),
    /** Người đang chờ xin vào (để người mới vào cũng trả lời được). */
    pendingKnockUserIds: z.array(Id),
  }),
);

export const ZoneEntered = defineMessage(
  "zone:entered",
  {
    zoneId: Id,
    userId: Id,
    via: z.enum(ZONE_ENTRY_KINDS),
    t: EpochMs,
    /** Chỉ có trong bản gửi cho người vừa vào. Lịch sử chat zone gửi ngay sau bằng chat:history. */
    context: ZoneContext.optional(),
  },
  {
    direction: "s2c",
    summary:
      "Một avatar bước vào zone. Bản gửi cho chính người đó kèm context; sau đó là chat:history và media:granted.",
    audience: "cả space",
  },
);

export const ZoneLeft = defineMessage(
  "zone:left",
  { zoneId: Id, userId: Id, t: EpochMs },
  { direction: "s2c", summary: "Một avatar ra khỏi zone.", audience: "cả space" },
);

export const ZoneBlocked = defineMessage(
  "zone:blocked",
  {
    zoneId: Id,
    reason: z.enum(ZONE_BLOCK_REASONS),
    /** true nếu được bấm Xin vào (zone đang khoá và chưa có lượt xin đang chờ). */
    canKnock: z.boolean(),
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary:
      "World chặn avatar ở ranh giới zone (coi như tường). Gửi tối đa 1 lần/2 giây cho mỗi zone (đề xuất).",
    rate: { max: 1, perMs: 2000 },
    audience: "người bị chặn",
  },
);

export const ZoneLock = defineMessage(
  "zone:lock",
  { clientMsgId: ClientMsgId },
  {
    direction: "c2s",
    summary: "Khoá zone đang đứng (zone open, có người). Zone lấy theo vị trí server giữ.",
    ack: true,
    rate: { max: 2, perMs: 5000 },
  },
);

export const ZoneUnlock = defineMessage(
  "zone:unlock",
  { clientMsgId: ClientMsgId },
  { direction: "c2s", summary: "Mở khoá zone đang đứng.", ack: true, rate: { max: 2, perMs: 5000 } },
);

export const ZoneLocked = defineMessage(
  "zone:locked",
  { zoneId: Id, byUserId: Id, t: EpochMs },
  {
    direction: "s2c",
    summary: "Zone vừa bị khoá (bản đồ hiện ổ khoá, cả ở mức toàn cảnh).",
    audience: "cả space",
  },
);

export const ZoneUnlocked = defineMessage(
  "zone:unlocked",
  { zoneId: Id, byUserId: Id.nullable(), reason: z.enum(ZONE_UNLOCK_REASONS), t: EpochMs },
  {
    direction: "s2c",
    summary: "Zone mở khoá: có người bấm mở (manual) hoặc người cuối cùng đã rời (emptied).",
    audience: "cả space",
  },
);

export const ZoneKnock = defineMessage(
  "zone:knock",
  { clientMsgId: ClientMsgId, zoneId: Id },
  {
    direction: "c2s",
    summary: "Xin vào một zone đang khoá. Avatar phải đứng sát ranh giới zone (≤ 2 ô, đề xuất).",
    ack: true,
    rate: { max: 1, perMs: 10_000 },
  },
);

export const ZoneCancelKnock = defineMessage(
  "zone:cancel_knock",
  { zoneId: Id },
  { direction: "c2s", summary: "Huỷ lượt xin vào đang chờ.", rate: { max: 2, perMs: 1000 } },
);

export const ZoneKnocked = defineMessage(
  "zone:knocked",
  { zoneId: Id, userId: Id, displayName: z.string().max(50), expiresAt: EpochMs, t: EpochMs },
  {
    direction: "s2c",
    summary: 'Có người xin vào zone ("An muốn vào"). Hết hạn sau 60 giây (đề xuất).',
    audience: "mọi người trong zone + người xin",
  },
);

export const ZoneAnswer = defineMessage(
  "zone:answer",
  { clientMsgId: ClientMsgId, userId: Id, accept: z.boolean() },
  {
    direction: "c2s",
    summary: "Người trong zone trả lời một lượt xin vào. Câu trả lời đầu tiên thắng.",
    ack: true,
    rate: { max: 5, perMs: 1000 },
  },
);

export const ZoneKnockAnswered = defineMessage(
  "zone:knock_answered",
  {
    zoneId: Id,
    userId: Id,
    outcome: z.enum(KNOCK_OUTCOMES),
    byUserId: Id.nullable(),
    /** Khi accepted: hạn để người xin đi vào (đề xuất 60 giây); quá hạn phải xin lại. */
    passUntil: EpochMs.nullable(),
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary: "Kết quả lượt xin vào: accepted, declined, expired (60 giây), cancelled.",
    audience: "mọi người trong zone + người xin",
  },
);

export const ZoneConfigured = defineMessage(
  "zone:configured",
  { zoneId: Id, name: z.string().min(1).max(40), privacy: ZonePrivacy, mode: ZoneMode, t: EpochMs },
  {
    direction: "s2c",
    summary: "Owner/Admin đổi tên hoặc cài đặt zone (privacy, mode) qua REST.",
    audience: "cả space",
  },
);

// ---------- media ----------

export const MediaGranted = defineMessage(
  "media:granted",
  {
    mediaRoom: MediaRoomName,
    zoneId: Id.nullable(),
    url: Url,
    token: z.string().min(1),
    expiresAt: EpochMs,
    canPublish: z.boolean(),
  },
  {
    direction: "s2c",
    summary:
      "MediaToken để vào media room: space-{spaceId} khi join space, zone-{zoneId} khi vào zone. Hết hạn 1 giờ.",
    audience: "một user",
  },
);

export const MediaRenew = defineMessage(
  "media:renew",
  { mediaRoom: MediaRoomName },
  {
    direction: "c2s",
    summary: "Xin MediaToken mới trước khi hết hạn (≥ 5 phút trước, đề xuất). Server trả media:granted.",
    rate: { max: 1, perMs: 10_000 },
  },
);

export const MediaRevoked = defineMessage(
  "media:revoked",
  { mediaRoom: MediaRoomName, reason: z.enum(MEDIA_REVOKE_REASONS), t: EpochMs },
  {
    direction: "s2c",
    summary: "Client phải rời media room (ra khỏi zone, zone đổi sang quiet, bị mời ra).",
    audience: "một user",
  },
);

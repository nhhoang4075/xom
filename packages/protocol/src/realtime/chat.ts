/** Chat 3 kênh: space, zone, dm. Xem spec/04-realtime.md §9. */
import { z } from "zod";
import { ChatChannel, ChatText, EpochMs, Id } from "#src/primitives.ts";
import { named } from "#src/registry.ts";
import { ClientMsgId, defineMessage } from "./define.ts";

/** Một tin chat trong realtime (ChatMessage), thời gian `t` là epoch ms. Dùng trong `chat:message` và `chat:history`. */
export const RtChatMessage = named(
  "RtChatMessage",
  z.object({
    chatMessageId: Id,
    channel: ChatChannel,
    spaceId: Id.nullable(),
    /** Có khi channel = zone. */
    zoneId: Id.nullable(),
    senderId: Id,
    /** Có khi channel = dm. */
    toUserId: Id.nullable(),
    text: z.string().max(2000),
    /** File gửi kèm (đã lưu vào tủ tài liệu, thư mục "Từ chat"). */
    fileId: Id.nullable(),
    t: EpochMs,
  }),
  "ChatMessage trong realtime (thời gian là epoch ms).",
);

/**
 * Gửi một tin vào kênh space, zone (zone đang đứng) hoặc dm.
 * Hướng: client → world.
 * Gửi: client; cần ack (`refId` = `chatMessageId`). Nhận: world, lưu rồi phát `chat:message`. Tối đa 5 tin/10 giây. Spec/04 §9.
 */
export const ChatSend = defineMessage(
  "chat:send",
  {
    clientMsgId: ClientMsgId,
    channel: ChatChannel,
    text: ChatText,
    /** Bắt buộc khi channel = dm, cấm với kênh khác. Kênh zone: client KHÔNG gửi zoneId, server lấy theo vị trí. */
    toUserId: Id.optional(),
    /** File đã tải lên qua REST (source = chat). */
    fileId: Id.optional(),
  },
  {
    direction: "c2s",
    summary: "Gửi tin vào kênh space, zone (zone đang đứng) hoặc dm.",
    ack: true,
    rate: { max: 5, perMs: 10_000 },
  },
);

/**
 * Một tin chat mới; tin kênh space/zone hiện bong bóng 4 giây trên đầu avatar.
 * Hướng: world → client.
 * Gửi: world sau khi lưu. Nhận: space = cả xóm; zone = người đang trong zone; dm = hai người.
 */
export const ChatMessageMsg = defineMessage(
  "chat:message",
  { chatMessage: RtChatMessage },
  {
    direction: "s2c",
    summary: "Một tin mới. Kênh space/zone hiện bong bóng 4 giây trên đầu avatar.",
    audience: "space: cả space; zone: người đang trong zone; dm: hai người",
  },
);

/**
 * Lịch sử chat của zone: 50 tin gần nhất trong 24 giờ, cũ trước mới sau (xem thêm bằng REST).
 * Hướng: world → client.
 * Gửi: world, ngay sau `zone:entered`. Nhận: người vừa vào zone.
 */
export const ChatHistory = defineMessage(
  "chat:history",
  {
    channel: z.literal("zone"),
    zoneId: Id,
    /** 50 tin gần nhất trong 24 giờ, cũ trước mới sau. Muốn xem thêm dùng REST. */
    chatMessages: z.array(RtChatMessage).max(50),
  },
  {
    direction: "s2c",
    summary: "Lịch sử chat zone, gửi ngay sau zone:entered cho người vừa vào.",
    audience: "người vừa vào zone",
  },
);

/**
 * Một tin chat bị xoá (người gửi tự xoá hoặc kiểm duyệt).
 * Hướng: world → client.
 * Gửi: world. Nhận: những ai đã nhận tin đó.
 */
export const ChatRemoved = defineMessage(
  "chat:removed",
  { chatMessageId: Id, channel: ChatChannel, t: EpochMs },
  {
    direction: "s2c",
    summary: "Một tin bị xoá (người gửi tự xoá hoặc kiểm duyệt).",
    audience: "những ai đã nhận tin đó",
  },
);

/** Kết nối, xác thực, ack, lỗi, ping. Xem spec/04-realtime.md §2–§5. */
import { z } from "zod";
import { EpochMs, ErrorCode } from "#src/common.ts";
import { CLOSE_REASONS } from "#src/enums.ts";
import { ClientMsgId, defineMessage, perSecond } from "./define.ts";

/**
 * Phiên bản giao thức realtime. Tăng khi có thay đổi phá vỡ tương thích
 * (xoá trường, đổi kiểu, đổi nghĩa). Thêm trường tuỳ chọn hoặc message mới thì không tăng.
 */
export const PROTOCOL_VERSION = 1;

export const ConnectionPing = defineMessage(
  "connection:ping",
  { clientT: EpochMs },
  {
    direction: "c2s",
    summary: "Nhịp sống tầng ứng dụng, mỗi 15 giây (đề xuất). Dùng để đo RTT và ước lượng giờ server.",
    rate: perSecond(1),
  },
);

export const ConnectionPong = defineMessage(
  "connection:pong",
  { clientT: EpochMs, t: EpochMs },
  {
    direction: "s2c",
    summary: "Trả lời connection:ping: lặp lại clientT, kèm giờ server t.",
    audience: "người gửi ping",
  },
);

export const ConnectionClosing = defineMessage(
  "connection:closing",
  {
    reason: z.enum(CLOSE_REASONS),
    /** Client có nên tự nối lại không. */
    retryable: z.boolean(),
    retryAfterMs: z.int().nonnegative().optional(),
  },
  {
    direction: "s2c",
    summary: "Server sắp đóng connection (ngay sau đó là frame close). Cho client biết có nên nối lại không.",
    audience: "connection bị đóng",
  },
);

export const MessageAcked = defineMessage(
  "message:acked",
  {
    clientMsgId: ClientMsgId,
    /** ID của bản ghi server vừa tạo, nếu có (chatMessageId, focusSessionId, thanksId…). */
    refId: z.string().optional(),
    t: EpochMs,
  },
  {
    direction: "s2c",
    summary:
      "Xác nhận đã xử lý một message C→S có clientMsgId. Gửi lại cùng clientMsgId thì nhận lại ack cũ (khử trùng).",
    audience: "người gửi",
  },
);

export const MessageRejected = defineMessage(
  "message:rejected",
  {
    /** Có nếu message bị từ chối mang clientMsgId. */
    clientMsgId: ClientMsgId.optional(),
    /** `type` của message bị từ chối (hoặc `unknown` nếu không đọc được). */
    refType: z.string().max(64),
    code: ErrorCode,
    detail: z.string().max(500).optional(),
    retryAfterMs: z.int().nonnegative().optional(),
  },
  {
    direction: "s2c",
    summary: "Từ chối một message C→S: sai schema, thiếu quyền, vượt tần suất, sai trạng thái.",
    audience: "người gửi",
  },
);

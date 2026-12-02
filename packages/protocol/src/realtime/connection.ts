/** Kết nối, xác thực, ack, lỗi, ping. Xem spec/04-realtime.md §2–§5. */
import { z } from "zod";
import { CLOSE_REASONS } from "#src/enums.ts";
import { EpochMs, ErrorCode } from "#src/primitives.ts";
import { ClientMsgId, defineMessage, perSecond } from "./define.ts";

/**
 * Hằng số: phiên bản giao thức realtime, gửi trong `space:join` và `space:snapshot`.
 * Tăng khi có thay đổi phá vỡ tương thích (xoá trường, đổi kiểu, đổi nghĩa); thêm trường tuỳ chọn hoặc message mới thì không tăng. Xem spec/04 §14.
 */
export const PROTOCOL_VERSION = 2;

/**
 * Nhịp sống tầng ứng dụng, client gửi mỗi 1 giây; dùng đo RTT và ước lượng lệch giờ server.
 * Hướng: client → world.
 * Gửi: client đã mở connection. Nhận: world, đáp `connection:pong`. Không nhận message nào trong 45 giây thì world đóng (`idle_timeout`). Spec/04 §2.
 */
export const ConnectionPing = defineMessage(
  "connection:ping",
  { clientT: EpochMs },
  {
    direction: "c2s",
    summary: "Nhịp sống tầng ứng dụng, mỗi 1 giây. Dùng để đo RTT và ước lượng giờ server.",
    rate: perSecond(1),
  },
);

/**
 * Trả lời `connection:ping`: lặp lại `clientT` và kèm giờ server `t`.
 * Hướng: world → client.
 * Gửi: world, ngay khi nhận ping. Nhận: chính connection đã gửi ping.
 */
export const ConnectionPong = defineMessage(
  "connection:pong",
  {
    clientT: EpochMs,
    t: EpochMs,
    /** Tick server vừa xử lý xong. */
    tick: z.int().nonnegative(),
    /** Số input của connection bị bỏ vì trễ từ lúc join. */
    late: z.int().nonnegative(),
    /** Nhỏ nhất kể từ pong trước của (giờ dự định chạy tick nhãn − giờ input đến) trên các input đã áp; bỏ trống nếu không có input. */
    slackMs: z.number().optional(),
  },
  {
    direction: "s2c",
    summary: "Trả lời connection:ping: lặp lại clientT, kèm giờ server t, tick, late và slackMs.",
    audience: "người gửi ping",
  },
);

/**
 * Báo trước rằng world sắp đóng connection (ngay sau là frame close), cho client biết có nên nối lại không.
 * Hướng: world → client.
 * Gửi: world, mọi lúc đóng chủ động (xem {@link CLOSE_REASONS}). Nhận: connection bị đóng. `retryable: false` thì client không tự nối lại.
 */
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

/**
 * Xác nhận đã xử lý một message client có `clientMsgId`.
 * Hướng: world → client.
 * Gửi: world, sau khi xử lý xong. Nhận: người gửi message. Gửi lại cùng `clientMsgId` thì nhận lại đúng ack cũ (khử trùng 5 phút). Spec/04 §4.
 */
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

/**
 * Từ chối một message client: sai schema, thiếu quyền, vượt tần suất hoặc sai trạng thái.
 * Hướng: world → client.
 * Gửi: world, thay cho ack hoặc khi không đọc được message. Nhận: người gửi. `code` thuộc {@link ERROR_CODES}. Spec/04 §5.
 */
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

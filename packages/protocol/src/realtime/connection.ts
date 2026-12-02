import { z } from "zod";
import { CLOSE_REASONS } from "#src/enums.ts";
import { EpochMs, ErrorCode } from "#src/primitives.ts";
import { ClientMsgId, defineMessage, perSecond } from "./define.ts";

export const PROTOCOL_VERSION = 2;

export const ConnectionPing = defineMessage(
  "connection:ping",
  { clientT: EpochMs },
  {
    direction: "c2s",
    summary: "Nhịp sống tầng ứng dụng, mỗi 1 giây. Dùng để đo RTT và ước lượng giờ server.",
    rate: perSecond(1),
  },
);

export const ConnectionPong = defineMessage(
  "connection:pong",
  {
    clientT: EpochMs,
    t: EpochMs,
    tick: z.int().nonnegative(),
    late: z.int().nonnegative(),
    slackMs: z.number().optional(),
  },
  {
    direction: "s2c",
    summary: "Trả lời connection:ping: lặp lại clientT, kèm giờ server t, tick, late và slackMs.",
    audience: "người gửi ping",
  },
);

export const ConnectionClosing = defineMessage(
  "connection:closing",
  {
    reason: z.enum(CLOSE_REASONS),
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
    clientMsgId: ClientMsgId.optional(),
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

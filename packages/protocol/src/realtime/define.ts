import { z } from "zod";
import { named } from "#src/registry.ts";

/** Chiều của một message realtime: `c2s` (client → world) hoặc `s2c` (world → client). */
export type Direction = "c2s" | "s2c";

/** Giới hạn tần suất theo connection: tối đa `max` message trong cửa sổ trượt `perMs` mili giây. */
export type RateLimit = { max: number; perMs: number };

/**
 * Metadata mô tả một message realtime, khai báo cùng schema qua {@link defineMessage} và xuất ra AsyncAPI.
 * Các trường: `direction`, `summary` (mô tả ngắn), `rate`, `ack` (C→S cần ack), `audience` (S→C ai nhận).
 */
export type MessageMeta = {
  direction: Direction;
  /** Mô tả ngắn tiếng Việt (xuất ra AsyncAPI). */
  summary: string;
  /** C→S: giới hạn tần suất (đề xuất). S→C: tần suất tối đa server gửi, nếu có. */
  rate?: RateLimit;
  /** C→S: server trả `message:acked` hoặc `message:rejected` theo `clientMsgId`. */
  ack?: boolean;
  /** S→C: ai nhận. */
  audience?: string;
};

/** Một dòng trong bảng {@link messageDefs}: metadata cộng `type`, tên schema (`id`) và schema zod của message. */
export type MessageDef = MessageMeta & { type: string; id: string; schema: z.ZodObject };

/** Bảng mọi message realtime đã khai báo bằng {@link defineMessage} (cả hai chiều). Generator contracts và test đặt tên đọc bảng này. */
export const messageDefs: MessageDef[] = [];

/** Suy tên schema công khai từ `type`: `avatar:move` → `AvatarMoveMessage`, `zone:cancel_knock` → `ZoneCancelKnockMessage`. */
export function messageSchemaId(type: string): string {
  return `${type
    .split(/[:_]/)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("")}Message`;
}

/** Mã do client sinh (UUID, 8–64 ký tự) cho message cần ack, để server khử trùng và ghép `message:acked`/`message:rejected`. Xem spec/04 §4. */
export const ClientMsgId = z.string().min(8).max(64);

/**
 * Khai báo một message realtime: thêm trường `type` literal vào `shape`, đăng ký tên vào {@link contractRegistry} và ghi metadata vào {@link messageDefs}.
 * Trả về schema zod của message. Quy tắc tên: `entity:verb` (C→S mệnh lệnh, S→C quá khứ hoặc danh từ trạng thái).
 */
export function defineMessage<const T extends string, S extends z.ZodRawShape>(
  type: T,
  shape: S,
  meta: MessageMeta,
) {
  const schema = z.object({ type: z.literal(type), ...shape });
  const id = messageSchemaId(type);
  named(id, schema, meta.summary);
  messageDefs.push({ ...meta, type, id, schema: schema as unknown as z.ZodObject });
  return schema;
}

/** Tạo {@link RateLimit} "tối đa `max` message mỗi giây". */
export const perSecond = (max: number): RateLimit => ({ max, perMs: 1000 });

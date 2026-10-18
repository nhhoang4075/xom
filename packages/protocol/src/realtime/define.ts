import { z } from "zod";
import { named } from "#src/common.ts";

export type Direction = "c2s" | "s2c";

/** Giới hạn tần suất theo connection: tối đa `max` message trong cửa sổ trượt `perMs`. */
export type RateLimit = { max: number; perMs: number };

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

export type MessageDef = MessageMeta & { type: string; id: string; schema: z.ZodObject };

export const messageDefs: MessageDef[] = [];

/** `avatar:move` → `AvatarMoveMessage`; `zone:cancel_knock` → `ZoneCancelKnockMessage`. */
export function messageSchemaId(type: string): string {
  return `${type
    .split(/[:_]/)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("")}Message`;
}

/** Mã do client sinh (UUID) để khử trùng và ghép ack. */
export const ClientMsgId = z.string().min(8).max(64);

/** Khai báo một message realtime: thêm trường `type` literal, đăng ký vào registry và bảng meta. */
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

export const perSecond = (max: number): RateLimit => ({ max, perMs: 1000 });

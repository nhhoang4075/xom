/**
 * Codec MessagePack cho realtime. Frame WebSocket luôn là binary; frame text bị từ chối.
 * - Decode: bytes → unknown (MessagePack) → zod safeParse.
 * - Encode: mặc định validate trước khi mã hoá; đường nóng (avatars:delta mỗi tick) có thể tắt validate.
 */
import { Decoder, Encoder } from "@msgpack/msgpack";
import type { z } from "zod";
import { ClientMessage, ServerMessage } from "./realtime/index.ts";

/** Hằng số: kích thước tối đa (byte) của một frame client gửi lên world, 4 KB (đề xuất). Lớn hơn bị bỏ với reason `too_large`. */
export const MAX_CLIENT_FRAME_BYTES = 4 * 1024;

const encoder = new Encoder({ ignoreUndefined: true });
const decoder = new Decoder();

/**
 * Kết quả giải mã một frame: `{ ok: true, message }` hoặc `{ ok: false, reason, type?, issues? }`.
 * `reason`: `too_large` (quá cỡ), `not_msgpack` (không phải MessagePack), `invalid` (sai schema; kèm `type` nếu đọc được và `issues` của zod).
 */
export type DecodeResult<T> =
  | { ok: true; message: T }
  | {
      ok: false;
      reason: "too_large" | "not_msgpack" | "invalid";
      type?: string;
      issues?: z.core.$ZodIssue[];
    };

/** Tuỳ chọn khi mã hoá: `validate: false` bỏ qua kiểm tra zod (dành cho đường nóng như `avatars:delta` mỗi tick). */
export type EncodeOptions = { validate?: boolean };

/** Mã hoá một giá trị thành MessagePack, không kiểm tra schema (hàm nền cho `encodeClientMessage`/`encodeServerMessage`). */
export function encodeMessage(message: unknown): Uint8Array {
  return encoder.encode(message);
}

function decodeWith<T>(
  schema: z.ZodType<T>,
  bytes: Uint8Array | ArrayBuffer,
  maxBytes: number,
): DecodeResult<T> {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (view.byteLength > maxBytes) return { ok: false, reason: "too_large" };
  let raw: unknown;
  try {
    raw = decoder.decode(view);
  } catch {
    return { ok: false, reason: "not_msgpack" };
  }
  const parsed = schema.safeParse(raw);
  if (parsed.success) return { ok: true, message: parsed.data };
  const type =
    raw && typeof raw === "object" && typeof (raw as { type?: unknown }).type === "string"
      ? (raw as { type: string }).type
      : undefined;
  return { ok: false, reason: "invalid", type, issues: parsed.error.issues };
}

/** Giải mã và kiểm tra một frame binary client gửi lên. World dùng; giới hạn {@link MAX_CLIENT_FRAME_BYTES}. */
export function decodeClientMessage(bytes: Uint8Array | ArrayBuffer): DecodeResult<ClientMessage> {
  return decodeWith(ClientMessage, bytes, MAX_CLIENT_FRAME_BYTES);
}

/** Giải mã và kiểm tra một frame binary server gửi xuống. Client (web, world-view) dùng; không giới hạn cỡ. */
export function decodeServerMessage(bytes: Uint8Array | ArrayBuffer): DecodeResult<ServerMessage> {
  return decodeWith(ServerMessage, bytes, Number.POSITIVE_INFINITY);
}

/** Mã hoá message client thành frame binary MessagePack, mặc định validate trước. Client dùng. */
export function encodeClientMessage(message: ClientMessage, opts: EncodeOptions = {}): Uint8Array {
  return encodeMessage(opts.validate === false ? message : ClientMessage.parse(message));
}

/** Mã hoá message server thành frame binary MessagePack, mặc định validate trước; `validate: false` cho `avatars:delta`. World dùng. */
export function encodeServerMessage(message: ServerMessage, opts: EncodeOptions = {}): Uint8Array {
  return encodeMessage(opts.validate === false ? message : ServerMessage.parse(message));
}

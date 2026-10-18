/**
 * Codec MessagePack cho realtime. Frame WebSocket luôn là binary; frame text bị từ chối.
 * - Decode: bytes → unknown (MessagePack) → zod safeParse.
 * - Encode: mặc định validate trước khi mã hoá; đường nóng (avatars:delta mỗi tick) có thể tắt validate.
 */
import { Decoder, Encoder } from "@msgpack/msgpack";
import type { z } from "zod";
import { ClientMessage, ServerMessage } from "./realtime/index.ts";

/** Kích thước tối đa một frame client gửi lên (đề xuất). */
export const MAX_CLIENT_FRAME_BYTES = 4 * 1024;

const encoder = new Encoder({ ignoreUndefined: true });
const decoder = new Decoder();

export type DecodeResult<T> =
  | { ok: true; message: T }
  | {
      ok: false;
      reason: "too_large" | "not_msgpack" | "invalid";
      type?: string;
      issues?: z.core.$ZodIssue[];
    };

export type EncodeOptions = { validate?: boolean };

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

/** Gateway dùng: giải mã và kiểm tra message client gửi lên. */
export function decodeClientMessage(bytes: Uint8Array | ArrayBuffer): DecodeResult<ClientMessage> {
  return decodeWith(ClientMessage, bytes, MAX_CLIENT_FRAME_BYTES);
}

/** Client dùng: giải mã và kiểm tra message server gửi xuống. */
export function decodeServerMessage(bytes: Uint8Array | ArrayBuffer): DecodeResult<ServerMessage> {
  return decodeWith(ServerMessage, bytes, Number.POSITIVE_INFINITY);
}

export function encodeClientMessage(message: ClientMessage, opts: EncodeOptions = {}): Uint8Array {
  return encodeMessage(opts.validate === false ? message : ClientMessage.parse(message));
}

export function encodeServerMessage(message: ServerMessage, opts: EncodeOptions = {}): Uint8Array {
  return encodeMessage(opts.validate === false ? message : ServerMessage.parse(message));
}

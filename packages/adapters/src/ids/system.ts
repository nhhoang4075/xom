import type { IdGenerator } from "@xom/core/ports/id";
import { toBase64Url } from "#src/base64url.ts";

/**
 * Bộ sinh ID thật: `uuid()` là UUIDv7; `token(bytes)` là chuỗi base64url của `bytes` byte ngẫu nhiên mật mã (mặc định 32 byte = 256 bit).
 */
export const systemIds: IdGenerator = {
  uuid: () => Bun.randomUUIDv7(),
  token: (bytes = 32) => toBase64Url(crypto.getRandomValues(new Uint8Array(bytes))),
};

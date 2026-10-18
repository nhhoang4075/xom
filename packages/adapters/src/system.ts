import type { Clock } from "@xom/core/ports/clock";
import type { IdGenerator } from "@xom/core/ports/id";

/** Đồng hồ thật: giờ hệ thống. */
export const systemClock: Clock = { now: () => new Date() };

/** Đồng hồ cho test, chỉnh được bằng `set` và `advance`. Mặc định đứng ở 2026-10-18 03:00 UTC. */
export class FakeClock implements Clock {
  constructor(private current: Date = new Date("2026-10-18T03:00:00.000Z")) {}
  /** Thời điểm hiện tại của đồng hồ giả (bản sao, sửa không ảnh hưởng đồng hồ). */
  now(): Date {
    return new Date(this.current);
  }
  /** Đặt đồng hồ về thời điểm `d`. */
  set(d: Date): void {
    this.current = new Date(d);
  }
  /** Tua đồng hồ tới trước `ms` mili giây. */
  advance(ms: number): void {
    this.current = new Date(this.current.getTime() + ms);
  }
}

/** Mã hoá byte thành base64url (`-` `_`, không có `=`). */
export function toBase64Url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** Giải mã base64url thành byte. */
export function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replaceAll("-", "+").replaceAll("_", "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Bộ sinh ID thật: `uuid()` là UUIDv7; `token(bytes)` là chuỗi base64url của `bytes` byte ngẫu nhiên mật mã (mặc định 32 byte = 256 bit).
 */
export const systemIds: IdGenerator = {
  uuid: () => Bun.randomUUIDv7(),
  token: (bytes = 32) => toBase64Url(crypto.getRandomValues(new Uint8Array(bytes))),
};

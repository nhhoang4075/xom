import type { Clock } from "@xom/core/ports/clock";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import { fromBase64Url, toBase64Url } from "#src/base64url.ts";

const enc = new TextEncoder();
const dec = new TextDecoder();

/**
 * Ký và kiểm token tự chứa dạng `base64url(JSON kèm exp).base64url(HMAC-SHA256)`, chỉ dùng Web Crypto. Dùng cho AccessToken, cursor phân trang và `state` OAuth (spec/05 §2).
 * Bí mật phải từ 16 ký tự. Hết hạn do `exp` (giây) so với {@link Clock} đã tiêm vào.
 */
export class HmacTokenSigner implements TokenSigner {
  private key: Promise<CryptoKey>;

  constructor(
    secret: string,
    private clock: Clock,
  ) {
    if (secret.length < 16) throw new Error("HMAC secret must be at least 16 characters");
    this.key = crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
      "sign",
      "verify",
    ]);
  }

  /** Ký `payload`, thêm `exp` = bây giờ + `ttlSeconds`. */
  async sign(payload: Record<string, unknown>, ttlSeconds: number): Promise<string> {
    const exp = Math.floor(this.clock.now().getTime() / 1000) + ttlSeconds;
    const body = toBase64Url(enc.encode(JSON.stringify({ ...payload, exp })));
    const sig = await crypto.subtle.sign("HMAC", await this.key, enc.encode(body));
    return `${body}.${toBase64Url(new Uint8Array(sig))}`;
  }

  /**
   * Kiểm token: trả payload nếu chữ ký đúng (so sánh hằng thời gian) và chưa hết hạn; mọi trường hợp khác (sai dạng, sai chữ ký, hết hạn, JSON hỏng) trả `null`, không ném lỗi.
   */
  async verify(token: string): Promise<Record<string, unknown> | null> {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [body, sig] = parts as [string, string];
    try {
      // crypto.subtle.verify compares in constant time
      const ok = await crypto.subtle.verify("HMAC", await this.key, fromBase64Url(sig), enc.encode(body));
      if (!ok) return null;
      const payload = JSON.parse(dec.decode(fromBase64Url(body))) as Record<string, unknown>;
      if (typeof payload.exp !== "number" || payload.exp * 1000 <= this.clock.now().getTime()) return null;
      return payload;
    } catch {
      return null;
    }
  }
}

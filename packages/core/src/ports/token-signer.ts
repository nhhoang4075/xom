/** Port ký token không trạng thái (HMAC). Dùng cho access token và `state` của OAuth; không dùng cho bí mật dùng một lần. */
export interface TokenSigner {
  /** Ký `payload` (object JSON); token hết hạn sau `ttlSeconds` giây tính từ giờ của signer. */
  sign(payload: Record<string, unknown>, ttlSeconds: number): Promise<string>;
  /** Trả payload nếu hợp lệ; trả `null` khi chữ ký sai, token hỏng hoặc hết hạn. */
  verify(token: string): Promise<Record<string, unknown> | null>;
}

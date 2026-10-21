/**
 * Tham số một lần kiểm tra hoặc tiêu thụ rate limit (spec/05 §6).
 */
export type RateLimitRequest = {
  /** Khoá duy nhất của chủ thể (ví dụ: `user:123`, `ip:1.2.3.4`, `endpoint:POST:/spaces:user:123`). */
  key: string;
  /** Tên luật hiển thị trong header Structured Fields (ví dụ: "user", "ip", "spaces"). */
  policyName: string;
  /** Hạn mức tối đa trong một cửa sổ. */
  limit: number;
  /** Độ dài cửa sổ tính bằng giây. */
  windowSeconds: number;
  /** Số lượt tiêu thụ (mặc định 1). */
  cost?: number;
};

/**
 * Kết quả kiểm tra rate limit theo draft-ietf-httpapi-ratelimit-headers bản -11 (RFC 9651 Structured Fields).
 */
export type RateLimitResult = {
  /** Có được phép thực hiện request tiếp không. */
  allowed: boolean;
  /** Hạn mức tối đa (tham số `q` trong RateLimit-Policy). */
  limit: number;
  /** Số request còn lại trong cửa sổ hiện tại (tham số `r` trong RateLimit). */
  remaining: number;
  /** Số giây còn lại của cửa sổ hiện tại (tham số `t` trong RateLimit). */
  resetSeconds: number;
  /** Số mili-giây cần chờ khi bị chặn (`allowed === false`). */
  retryAfterMs: number;
  /** Giá trị header `RateLimit-Policy` (ví dụ: `"user";q=120;w=60`). */
  policyHeader: string;
  /** Giá trị header `RateLimit` (ví dụ: `"user";r=119;t=60`). */
  limitHeader: string;
};

/**
 * Port giới hạn tốc độ (rate limiter): adapter bộ nhớ cho local/test, Redis cho staging/production (spec/05 §6).
 */
export interface RateLimiter {
  /**
   * Tiêu thụ một hoặc nhiều lượt trong cửa sổ. Nếu vượt hạn mức thì `allowed === false` kèm `retryAfterMs`.
   */
  consume(req: RateLimitRequest): Promise<RateLimitResult>;
}

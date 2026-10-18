import type { z } from "zod";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * Xác thực tối thiểu:
 * - `public`: không cần đăng nhập.
 * - `optional`: có token thì cá nhân hoá, không có vẫn trả.
 * - `user`: cần AccessToken (Bearer).
 * - `refresh`: cần cookie RefreshToken.
 * - `signature`: chữ ký webhook (LiveKit).
 */
export type AuthKind = "public" | "optional" | "user" | "refresh" | "signature";

export type Endpoint = {
  operationId: string;
  method: HttpMethod;
  /** Path dưới `/v1` (trừ khi `absolute`), tham số dạng `:spaceId`. */
  path: string;
  absolute?: boolean;
  tag: string;
  summary: string;
  auth: AuthKind;
  /** Quyền tối thiểu (chữ, theo 02-domain), ví dụ "member", "owner/admin", "chủ file hoặc owner/admin". */
  permission: string;
  params?: z.ZodObject;
  query?: z.ZodObject;
  body?: z.ZodType;
  /** null = 204 No Content. */
  response: z.ZodType | null;
  /** Mã thành công, mặc định 200 (201 cho POST tạo mới khi khai báo). */
  status?: 200 | 201 | 202 | 204 | 302;
  /** Bắt buộc header `Idempotency-Key`. */
  idempotent?: boolean;
  /** Kiểu nội dung trả về khác JSON (ví dụ text/calendar). */
  contentType?: string;
  /** Rate limit riêng (đề xuất), ví dụ "5/phút/IP". */
  rateLimit?: string;
  notes?: string;
};

export const endpoints: Endpoint[] = [];

export function defineEndpoint(e: Endpoint): Endpoint {
  if (endpoints.some((x) => x.operationId === e.operationId))
    throw new Error(`operationId trùng: ${e.operationId}`);
  endpoints.push(e);
  return e;
}

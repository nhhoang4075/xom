import type { z } from "zod";

/** Phương thức HTTP mà một {@link Endpoint} dùng. */
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/**
 * Mức xác thực tối thiểu của một endpoint:
 * - `public`: không cần đăng nhập.
 * - `optional`: có token thì cá nhân hoá, không có vẫn trả.
 * - `user`: cần AccessToken (Bearer).
 * - `refresh`: cần cookie RefreshToken.
 * - `signature`: chữ ký webhook (LiveKit).
 */
export type AuthKind = "public" | "optional" | "user" | "refresh" | "signature";

/**
 * Khai báo một endpoint REST: nguồn sự thật để sinh openapi.yaml và kiểm tra request/response.
 * Tạo bằng {@link defineEndpoint}; xem spec/05-api.md.
 */
export type Endpoint = {
  /** Tên duy nhất của thao tác (camelCase), dùng làm `operationId` trong OpenAPI. */
  operationId: string;
  /** Phương thức HTTP. */
  method: HttpMethod;
  /** Path dưới `/v1` (trừ khi `absolute`), tham số dạng `:spaceId`. */
  path: string;
  /** true = path tính từ gốc, không có tiền tố `/v1` (ví dụ `/.well-known/jwks.json`). */
  absolute?: boolean;
  /** Nhóm của endpoint trong tài liệu OpenAPI. */
  tag: string;
  /** Mô tả một dòng bằng tiếng Việt. */
  summary: string;
  /** Mức xác thực tối thiểu. */
  auth: AuthKind;
  /** Quyền tối thiểu (chữ, theo 02-domain), ví dụ "member", "owner/admin", "chủ file hoặc owner/admin". */
  permission: string;
  /** Schema tham số trong path. */
  params?: z.ZodObject;
  /** Schema query string. */
  query?: z.ZodObject;
  /** Schema body của request. */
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
  /** Ghi chú thêm: lỗi đặc thù, tác dụng phụ, sự kiện phát ra. */
  notes?: string;
};

/** Danh sách mọi endpoint đã khai báo, theo thứ tự import (quyết định thứ tự trong openapi.yaml). */
export const endpoints: Endpoint[] = [];

/** Đăng ký một endpoint vào {@link endpoints} và trả lại chính nó. Ném lỗi nếu `operationId` trùng. */
export function defineEndpoint(e: Endpoint): Endpoint {
  if (endpoints.some((x) => x.operationId === e.operationId))
    throw new Error(`operationId trùng: ${e.operationId}`);
  endpoints.push(e);
  return e;
}

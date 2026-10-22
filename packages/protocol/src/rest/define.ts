import type { z } from "zod";

/** Cửa sổ tính của một luật rate limit, và số giây tương ứng (khớp tham số `w` của header `RateLimit-Policy`). */
export const RATE_LIMIT_WINDOW_SECONDS = { minute: 60, hour: 3600, day: 86400 } as const;
export type RateLimitWindow = keyof typeof RATE_LIMIT_WINDOW_SECONDS;

/** Chủ thể bị đếm: user, địa chỉ IP, email gửi tới, token trong link, hoặc một user trong một space. */
export const RATE_LIMIT_SCOPES = ["user", "ip", "email", "token", "user_in_space"] as const;
export type RateLimitScope = (typeof RATE_LIMIT_SCOPES)[number];

/** Một luật: tối đa `limit` request mỗi `window` cho mỗi `scope`. */
export type RateLimitRule = { limit: number; window: RateLimitWindow; scope: RateLimitScope };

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
  /** Path sau tiền tố phiên bản (`/v1`, `/v2`…; không có tiền tố nếu `absolute`), tham số dạng `:spaceId`. */
  path: string;
  /**
   * Phiên bản API của endpoint, mặc định {@link DEFAULT_API_VERSION} (1) → URL `/v1/...`.
   * Chỉ tăng khi đổi phá vỡ (xoá/đổi tên trường, đổi kiểu, thêm trường bắt buộc ở request): khai báo endpoint mới
   * cùng `path`, `version: 2`, `operationId` mới (ví dụ `updateMeV2`), và đánh dấu bản cũ `deprecated` + `replacedBy`.
   * Xem spec/05-api.md §10.
   */
  version?: number;
  /** true = path tính từ gốc, không có tiền tố phiên bản (ví dụ `/.well-known/jwks.json`). Không dùng cùng `version`. */
  absolute?: boolean;
  /** Bản cũ đang chờ bỏ: vẫn chạy, nhưng client mới phải dùng `replacedBy`. Xuất ra OpenAPI là `deprecated: true`. */
  deprecated?: boolean;
  /** `operationId` của endpoint thay thế (thường là bản `version` mới hơn). Bắt buộc khi `deprecated`. */
  replacedBy?: string;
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
  /** Luật rate limit riêng của endpoint (05 §6); nhiều luật thì áp tất cả, request vượt bất kỳ luật nào đều bị 429. */
  rateLimit?: readonly RateLimitRule[];
  /** Ghi chú thêm: lỗi đặc thù, tác dụng phụ, sự kiện phát ra. */
  notes?: string;
};

/** Hằng số: phiên bản API mặc định của endpoint không khai báo `version`. */
export const DEFAULT_API_VERSION = 1;

/** Path đầy đủ theo phiên bản: `apiPath("/me")` → `/v1/me`, `apiPath("/me", 2)` → `/v2/me`. */
export function apiPath(path: string, version: number = DEFAULT_API_VERSION): string {
  return `/v${version}${path}`;
}

/** URL thật của một endpoint (chưa gồm host): `absolute` thì giữ nguyên `path`, còn lại thêm tiền tố phiên bản. */
export function endpointPath(e: Pick<Endpoint, "path" | "version" | "absolute">): string {
  return e.absolute ? e.path : apiPath(e.path, e.version);
}

/** Danh sách mọi endpoint đã khai báo, theo thứ tự import (quyết định thứ tự trong openapi.yaml). */
export const endpoints: Endpoint[] = [];

/**
 * Đăng ký một endpoint vào {@link endpoints} và trả lại chính nó.
 * Ném lỗi nếu `operationId` trùng, `method` + URL trùng, `version` không phải số nguyên ≥ 1, dùng `version` cùng `absolute`,
 * hoặc `deprecated` mà thiếu `replacedBy`. (`replacedBy` có tồn tại hay không được kiểm ở test, vì endpoint mới có thể khai báo sau.)
 * Giữ nguyên kiểu được khai báo (`operationId` literal, kiểu của từng schema) để `EndpointMap` suy ra kiểu theo `operationId`.
 */
export function defineEndpoint<const E extends Endpoint>(e: E): E {
  if (endpoints.some((x) => x.operationId === e.operationId))
    throw new Error(`operationId trùng: ${e.operationId}`);
  if (e.version !== undefined && (!Number.isInteger(e.version) || e.version < 1))
    throw new Error(`${e.operationId}: version phải là số nguyên ≥ 1`);
  if (e.absolute && e.version !== undefined)
    throw new Error(`${e.operationId}: endpoint absolute không có phiên bản`);
  if (e.deprecated && !e.replacedBy) throw new Error(`${e.operationId}: deprecated phải có replacedBy`);
  const url = `${e.method} ${endpointPath(e)}`;
  if (endpoints.some((x) => `${x.method} ${endpointPath(x)}` === url)) throw new Error(`URL trùng: ${url}`);
  endpoints.push(e);
  return e;
}

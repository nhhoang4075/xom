/**
 * DTO và danh sách endpoint REST (apps/api, base `/v1`, endpoint `version: 2` ở `/v2`). Spec: spec/05-api.md §10.
 * Thứ tự import quyết định thứ tự endpoint trong openapi.yaml.
 */

export * from "./activity.ts";
export {
  type AuthKind,
  apiPath,
  DEFAULT_API_VERSION,
  type Endpoint,
  endpointPath,
  endpoints,
  type HttpMethod,
  RATE_LIMIT_SCOPES,
  RATE_LIMIT_WINDOW_SECONDS,
  type RateLimitRule,
  type RateLimitScope,
  type RateLimitWindow,
} from "./define.ts";
export { type EndpointMap, endpointById, type OperationId } from "./endpoint-map.ts";
export * from "./social.ts";
export * from "./spaces.ts";
export * from "./users.ts";

/** Hằng số: base path của REST phiên bản 1 (`/v1`). Endpoint `version: 2` nằm dưới `/v2`; dùng {@link endpointPath} để lấy URL thật. */
export const API_BASE = "/v1";
/** Hằng số: tên header idempotency, bắt buộc cho endpoint có `idempotent: true`. */
export const IDEMPOTENCY_HEADER = "Idempotency-Key";
/**
 * Hằng số: tên cookie chứa RefreshToken (`HttpOnly; Secure; SameSite=Lax; Path=/v1/auth`, Secure ở mọi môi trường).
 * Chỉ dùng cho `/auth/refresh` và `/auth/logout`; endpoint khác xác thực bằng `Authorization: Bearer <AccessToken>` (spec/05 §2).
 */
export const REFRESH_COOKIE = "xom_rt";
/** Hằng số: thời gian sống của AccessToken, 15 phút (tính bằng giây). */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

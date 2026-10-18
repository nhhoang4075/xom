/**
 * DTO và danh sách endpoint REST (apps/api, base `/v1`). Spec: spec/05-api.md.
 * Thứ tự import quyết định thứ tự endpoint trong openapi.yaml.
 */

export * from "./activity.ts";
export { type AuthKind, type Endpoint, endpoints, type HttpMethod } from "./define.ts";
export * from "./social.ts";
export * from "./spaces.ts";
export * from "./users.ts";

/** Base path của REST. */
export const API_BASE = "/v1";
/** Header idempotency bắt buộc cho endpoint có `idempotent: true`. */
export const IDEMPOTENCY_HEADER = "Idempotency-Key";
/**
 * Cookie chứa RefreshToken, đồng thời là phiên đăng nhập (httpOnly, SameSite=Lax, Path=/;
 * Secure ở mọi môi trường trừ APP_ENV=dev|test). Path=/ để cookie cũng xác thực các endpoint khác, không chỉ /v1/auth.
 */
export const REFRESH_COOKIE = "xom_rt";
/** AccessToken sống 15 phút. */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

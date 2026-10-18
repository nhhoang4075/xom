/**
 * DTO và danh sách endpoint REST (apps/api, base `/v1`). Spec: spec/05-api.md.
 * Thứ tự import quyết định thứ tự endpoint trong openapi.yaml.
 */

export * from "./activity.ts";
export { type AuthKind, type Endpoint, endpoints, type HttpMethod } from "./define.ts";
export * from "./social.ts";
export * from "./spaces.ts";
export * from "./users.ts";

/** Hằng số: base path của REST (mọi endpoint nằm dưới `/v1`, trừ khi `absolute`). */
export const API_BASE = "/v1";
/** Hằng số: tên header idempotency, bắt buộc cho endpoint có `idempotent: true`. */
export const IDEMPOTENCY_HEADER = "Idempotency-Key";
/**
 * Hằng số: tên cookie chứa RefreshToken, đồng thời là phiên đăng nhập (httpOnly, SameSite=Lax, Path=/;
 * Secure ở mọi môi trường trừ APP_ENV=dev|test). Path=/ để cookie cũng xác thực các endpoint khác, không chỉ /v1/auth.
 */
export const REFRESH_COOKIE = "xom_rt";
/** Hằng số: thời gian sống của AccessToken, 15 phút (tính bằng giây). */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

export * from "./activity.ts";
export * from "./chat-images.ts";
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
export * from "./radio-discs.ts";
export * from "./radio-tracks.ts";
export * from "./social.ts";
export * from "./spaces.ts";
export * from "./users.ts";

export const API_BASE = "/v1";
export const IDEMPOTENCY_HEADER = "Idempotency-Key";
export const REFRESH_COOKIE = "xom_rt";
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

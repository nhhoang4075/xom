/*
 * Token DI của NestJS: mỗi port một token, cộng hai token cấu hình (spec/03 §4).
 * Controller `@Inject` đúng port cần rồi ghép object đưa cho use case trong `@xom/services`.
 * Dùng `@Inject` tường minh vì Bun không phát metadata của decorator.
 */

/** Token của port DB (`Db` từ `@xom/db`). */
export const DB = Symbol("DB");
/** Token của port `Clock`. */
export const CLOCK = Symbol("CLOCK");
/** Token của port `IdGenerator`. */
export const IDS = Symbol("IDS");
export const COLLAB = Symbol("COLLAB");
/** Token của port `Mailer`. */
export const MAILER = Symbol("MAILER");
export const HUMAN_CHECK = Symbol("HUMAN_CHECK");
export const MEDIA = Symbol("MEDIA");
export const LIVEKIT_WEBHOOK = Symbol("LIVEKIT_WEBHOOK");
export const EVENT_BUS = Symbol("EVENT_BUS");
/** Token của port `IdentityProvider`. */
export const IDENTITY = Symbol("IDENTITY");
/** Token của port `TokenSigner`. */
export const TOKEN_SIGNER = Symbol("TOKEN_SIGNER");
/** Token của port `ObjectStore`. */
export const OBJECT_STORE = Symbol("OBJECT_STORE");
/** Token của port `RateLimiter`. */
export const RATE_LIMITER = Symbol("RATE_LIMITER");
export const PRESENCE_STORE = Symbol("PRESENCE_STORE");
/** Token của `ServiceConfig` (TTL, giới hạn, URL) mà use case trong `@xom/services` nhận. */
export const SERVICE_CONFIG = Symbol("SERVICE_CONFIG");
/** Token của {@link ApiConfig} đã kiểm tra (origin web, cookie secure...). */
export const CONFIG = Symbol("CONFIG");

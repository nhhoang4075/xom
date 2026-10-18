/**
 * Token DI của NestJS cho `Deps` (db, clock, ids, mailer, identity, signer, config) mà mọi controller tiêm vào để gọi use case trong `@xom/services`.
 * Dùng `@Inject` tường minh vì Bun không phát metadata của decorator.
 */
export const DEPS = Symbol("DEPS");
/** Token DI của NestJS cho {@link ApiConfig} đã kiểm tra (origin web, cookie secure...). */
export const CONFIG = Symbol("CONFIG");

import type { Clock } from "@xom/core/ports/clock";
import type { IdGenerator } from "@xom/core/ports/id";
import type { IdentityProvider } from "@xom/core/ports/identity";
import type { Mailer } from "@xom/core/ports/mailer";
import type { RateLimiter } from "@xom/core/ports/rate-limiter";
import type { ObjectStore } from "@xom/core/ports/object-store";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import { systemClock } from "#src/clock/system.ts";
import { type AppEnv, appEnv, type Env, isLocal, need, requireSecret } from "#src/env.ts";
import { FakeIdentityProvider } from "#src/identity/fake.ts";
import { GoogleIdentityProvider } from "#src/identity/google.ts";
import { systemIds } from "#src/ids/system.ts";
import { ConsoleMailer } from "#src/mailer/console.ts";
import { ResendMailer } from "#src/mailer/resend.ts";
import { MemoryRateLimiter } from "#src/rate-limiter/memory.ts";
import { RedisRateLimiter } from "#src/rate-limiter/redis.ts";
import { DiskObjectStore } from "#src/object-store/disk.ts";
import { R2ObjectStore } from "#src/object-store/r2.ts";
import { accessTokenSignerFromEnv } from "#src/token-signer/eddsa.ts";

/**
 * Chọn mailer theo `MAILER` (bắt buộc, không có mặc định): `resend` (cần `RESEND_API_KEY`, `MAIL_FROM`) hoặc `console`.
 * `console` chỉ cho phép khi `APP_ENV` là dev/test vì nó in link đăng nhập; trái lại ném lỗi.
 */
export function createMailer(env: Env): Mailer {
  const kind = need(env, "MAILER", "(console | resend); there is no default");
  if (kind === "console") {
    if (!isLocal(env))
      throw new Error("MAILER=console is only allowed when APP_ENV is dev or test (it prints login links)");
    return new ConsoleMailer();
  }
  if (kind === "resend") {
    return new ResendMailer({
      apiKey: need(env, "RESEND_API_KEY", "when MAILER=resend"),
      from: need(env, "MAIL_FROM", "when MAILER=resend"),
    });
  }
  throw new Error(`Unknown MAILER "${kind}" (expected console or resend)`);
}

/**
 * Chọn nhà cung cấp danh tính theo `IDENTITY` (bắt buộc, không có mặc định): `google` (cần `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`) hoặc `fake`.
 * `fake` chỉ cho phép khi `APP_ENV` là dev/test vì nó cho đăng nhập bằng email bất kỳ; trái lại ném lỗi.
 */
export function createIdentityProvider(env: Env): IdentityProvider {
  const kind = need(env, "IDENTITY", "(google | fake); there is no default");
  if (kind === "fake") {
    if (!isLocal(env))
      throw new Error("IDENTITY=fake is only allowed when APP_ENV is dev or test (it accepts any email)");
    return new FakeIdentityProvider(env.GOOGLE_REDIRECT_URI);
  }
  if (kind === "google") {
    return new GoogleIdentityProvider({
      clientId: need(env, "GOOGLE_CLIENT_ID", "when IDENTITY=google"),
      clientSecret: need(env, "GOOGLE_CLIENT_SECRET", "when IDENTITY=google"),
      redirectUri: need(env, "GOOGLE_REDIRECT_URI", "when IDENTITY=google"),
    });
  }
  throw new Error(`Unknown IDENTITY "${kind}" (expected google or fake)`);
}

/**
 * Chọn kho lưu trữ file theo `OBJECT_STORE` (bắt buộc, không có mặc định): `disk` hoặc `r2`.
 * `disk` chỉ cho phép khi `APP_ENV` là dev/test vì nó lưu file trên đĩa cục bộ; trái lại ném lỗi.
 */
export function createObjectStore(env: Env, clock: Clock): ObjectStore {
  const kind = need(env, "OBJECT_STORE", "(disk | r2); there is no default");
  if (kind === "disk") {
    if (!isLocal(env))
      throw new Error("OBJECT_STORE=disk is only allowed when APP_ENV is dev or test (stores files locally)");
    const secret = requireSecret(env, "OBJECT_STORE_SECRET");
    const baseDir = env.OBJECT_STORE_DIR || ".data/objects";
    const apiOrigin = env.API_ORIGIN || "http://localhost:3001";
    return new DiskObjectStore({ baseDir, apiOrigin, secret, clock });
  }
  if (kind === "r2") {
    return new R2ObjectStore();
  }
  throw new Error(`Unknown OBJECT_STORE "${kind}" (expected disk or r2)`);
}

/**
 * Chọn rate limiter theo môi trường: adapter bộ nhớ cho dev/test; staging/production đòi hỏi Redis (spec/05 §6).
 */
export function createRateLimiter(env: Env, clock: Clock = systemClock): RateLimiter {
  const kind = env.RATE_LIMITER ?? (isLocal(env) ? "memory" : undefined);
  if (!kind) {
    need(env, "RATE_LIMITER", "(memory | redis); there is no default in production");
  }
  if (kind === "memory") {
    if (!isLocal(env))
      throw new Error("RATE_LIMITER=memory is only allowed when APP_ENV is dev or test");
    return new MemoryRateLimiter(clock);
  }
  if (kind === "redis") {
    const url = need(env, "REDIS_URL", "when RATE_LIMITER=redis");
    return new RedisRateLimiter(url);
  }
  throw new Error(`Unknown RATE_LIMITER "${kind}" (expected memory or redis)`);
}

/**
 * Bộ adapter đã dựng từ env, truyền cho `Deps` của services: đồng hồ, sinh ID, mailer, identity, ký token,
 * kho file và rate limiter.
 */
export interface Adapters {
  appEnv: AppEnv;
  clock: Clock;
  ids: IdGenerator;
  mailer: Mailer;
  identity: IdentityProvider;
  signer: TokenSigner;
  objectStore: ObjectStore;
  rateLimiter: RateLimiter;
}

/**
 * Dựng toàn bộ adapter từ env; cấu hình thiếu hoặc không an toàn thì ném lỗi ngay lúc khởi động.
 * Signer AccessToken là JWT EdDSA từ `ACCESS_TOKEN_KEYS` + `ACCESS_TOKEN_CURRENT_KID` (xem {@link accessTokenSignerFromEnv}). Connection token không cần khoá: đó là chuỗi ngẫu nhiên, DB chỉ lưu hash.
 */
export function createAdapters(env: Env): Adapters {
  const clock = systemClock;
  const env_ = appEnv(env);
  return {
    appEnv: env_,
    clock,
    ids: systemIds,
    mailer: createMailer(env),
    identity: createIdentityProvider(env),
    signer: accessTokenSignerFromEnv(env, clock),
    objectStore: createObjectStore(env, clock),
    rateLimiter: createRateLimiter(env, clock),
  };
}

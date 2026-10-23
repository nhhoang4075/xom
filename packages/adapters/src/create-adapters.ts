import type { Clock } from "@xom/core/ports/clock";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { IdGenerator } from "@xom/core/ports/id";
import type { IdentityProvider } from "@xom/core/ports/identity";
import type { JobQueue } from "@xom/core/ports/job-queue";
import type { Mailer } from "@xom/core/ports/mailer";
import type { ObjectStore } from "@xom/core/ports/object-store";
import type { RateLimiter } from "@xom/core/ports/rate-limiter";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import { systemClock } from "#src/clock/system.ts";
import { type AppEnv, appEnv, type Env, isLocal, need, requireSecret } from "#src/env.ts";
import { MemoryEventBus } from "#src/event-bus/memory.ts";
import { RedisEventBus } from "#src/event-bus/redis.ts";
import { FakeIdentityProvider } from "#src/identity/fake.ts";
import { GoogleIdentityProvider } from "#src/identity/google.ts";
import { systemIds } from "#src/ids/system.ts";
import { BullMqJobQueue } from "#src/job-queue/bullmq.ts";
import { MemoryJobQueue } from "#src/job-queue/memory.ts";
import { ConsoleMailer } from "#src/mailer/console.ts";
import { ResendMailer } from "#src/mailer/resend.ts";
import { DiskObjectStore } from "#src/object-store/disk.ts";
import { R2ObjectStore } from "#src/object-store/r2.ts";
import { MemoryRateLimiter } from "#src/rate-limiter/memory.ts";
import { RedisRateLimiter } from "#src/rate-limiter/redis.ts";
import { SharedRedis } from "#src/redis/client.ts";
import { accessTokenSignerFromEnv } from "#src/token-signer/eddsa.ts";

/** Adapter giữ kết nối hoặc tiến trình nền cần đóng khi app tắt. */
export type Closable = { close(): Promise<void> };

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
 * `redis` là client dùng chung của tiến trình (do {@link createAdapters} tạo và đóng); không truyền thì dựng client riêng từ `REDIS_URL`
 * và limiter đóng nó trong `close()`.
 */
export function createRateLimiter(
  env: Env,
  clock: Clock = systemClock,
  redis?: SharedRedis,
): RateLimiter & Partial<Closable> {
  const kind = env.RATE_LIMITER ?? (isLocal(env) ? "memory" : undefined);
  if (!kind) {
    need(env, "RATE_LIMITER", "(memory | redis); there is no default in production");
  }
  if (kind === "memory") {
    if (!isLocal(env)) throw new Error("RATE_LIMITER=memory is only allowed when APP_ENV is dev or test");
    return new MemoryRateLimiter(clock);
  }
  if (kind === "redis") {
    const url = need(env, "REDIS_URL", "when RATE_LIMITER=redis");
    return new RedisRateLimiter(redis ?? new SharedRedis(url), clock, redis === undefined);
  }
  throw new Error(`Unknown RATE_LIMITER "${kind}" (expected memory or redis)`);
}

/**
 * Chọn EventBus theo `EVENT_BUS`: `memory` (mặc định chỉ khi `APP_ENV` là dev/test) hoặc `redis` (Redis Streams, spec/03 §4).
 * Staging/production phải đặt `EVENT_BUS` tường minh; `memory` ở đó bị cấm để không âm thầm quay về bản giả.
 * `redis` là client dùng chung của tiến trình; không truyền thì bus dựng client riêng từ `REDIS_URL` và đóng nó trong `close()`.
 */
export function createEventBus(env: Env, redis?: SharedRedis): EventBus & Partial<Closable> {
  const kind = env.EVENT_BUS ?? (isLocal(env) ? "memory" : undefined);
  if (!kind) {
    need(env, "EVENT_BUS", "(memory | redis); there is no default in production");
  }
  if (kind === "memory") {
    if (!isLocal(env)) throw new Error("EVENT_BUS=memory is only allowed when APP_ENV is dev or test");
    return new MemoryEventBus();
  }
  if (kind === "redis") {
    const url = need(env, "REDIS_URL", "when EVENT_BUS=redis");
    return new RedisEventBus(redis ?? new SharedRedis(url), { ownsRedis: redis === undefined });
  }
  throw new Error(`Unknown EVENT_BUS "${kind}" (expected memory or redis)`);
}

/**
 * Chọn JobQueue theo `JOB_QUEUE`: `memory` (chạy ngay; mặc định chỉ khi `APP_ENV` là dev/test) hoặc `bullmq` (spec/03 §4).
 * Staging/production phải đặt `JOB_QUEUE` tường minh; `memory` ở đó bị cấm.
 * `bullmq` dùng client dùng chung của tiến trình; không truyền thì hàng đợi dựng client riêng từ `REDIS_URL` và đóng nó trong `close()`.
 */
export function createJobQueue(env: Env, redis?: SharedRedis): JobQueue & Partial<Closable> {
  const kind = env.JOB_QUEUE ?? (isLocal(env) ? "memory" : undefined);
  if (!kind) {
    need(env, "JOB_QUEUE", "(memory | bullmq); there is no default in production");
  }
  if (kind === "memory") {
    if (!isLocal(env)) throw new Error("JOB_QUEUE=memory is only allowed when APP_ENV is dev or test");
    return new MemoryJobQueue();
  }
  if (kind === "bullmq") {
    const url = need(env, "REDIS_URL", "when JOB_QUEUE=bullmq");
    return new BullMqJobQueue(redis ?? new SharedRedis(url), { ownsRedis: redis === undefined });
  }
  throw new Error(`Unknown JOB_QUEUE "${kind}" (expected memory or bullmq)`);
}

/**
 * Bộ adapter đã dựng từ env, truyền cho `Deps` của services: đồng hồ, sinh ID, mailer, identity, ký token,
 * kho file, rate limiter, bus sự kiện và hàng đợi job.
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
  eventBus: EventBus;
  jobQueue: JobQueue;
  /** Đóng mọi kết nối mà adapter đang giữ (client Redis dùng chung). Gọi khi app tắt; gọi nhiều lần vẫn an toàn. */
  close(): Promise<void>;
}

/**
 * Dựng toàn bộ adapter từ env; cấu hình thiếu hoặc không an toàn thì ném lỗi ngay lúc khởi động.
 * Signer AccessToken là JWT EdDSA từ `ACCESS_TOKEN_KEYS` + `ACCESS_TOKEN_CURRENT_KID` (xem {@link accessTokenSignerFromEnv}). Connection token không cần khoá: đó là chuỗi ngẫu nhiên, DB chỉ lưu hash.
 */
export function createAdapters(env: Env): Adapters {
  const clock = systemClock;
  const env_ = appEnv(env);
  const redis = env.REDIS_URL ? new SharedRedis(env.REDIS_URL) : undefined; // lazy: không mở kết nối nếu không adapter nào dùng
  const rateLimiter = createRateLimiter(env, clock, redis);
  const eventBus = createEventBus(env, redis);
  const jobQueue = createJobQueue(env, redis);
  return {
    appEnv: env_,
    clock,
    ids: systemIds,
    mailer: createMailer(env),
    identity: createIdentityProvider(env),
    signer: accessTokenSignerFromEnv(env, clock),
    objectStore: createObjectStore(env, clock),
    rateLimiter,
    eventBus,
    jobQueue,
    close: async () => {
      // Stop subscriptions, workers and queues first, then the shared client they all use.
      await Promise.all([eventBus.close?.(), jobQueue.close?.()]);
      await redis?.close();
    },
  };
}

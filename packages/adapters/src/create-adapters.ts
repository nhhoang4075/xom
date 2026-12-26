import type { Clock } from "@xom/core/ports/clock";
import type { CollabGateway } from "@xom/core/ports/collab-gateway";
import type { EventBus } from "@xom/core/ports/event-bus";
import type { HumanCheck } from "@xom/core/ports/human-check";
import type { IdGenerator } from "@xom/core/ports/id";
import type { IdentityProvider } from "@xom/core/ports/identity";
import type { JobQueue } from "@xom/core/ports/job-queue";
import type { Mailer } from "@xom/core/ports/mailer";
import type { MediaProvider } from "@xom/core/ports/media";
import type { Notifier } from "@xom/core/ports/notifier";
import type { ObjectStore } from "@xom/core/ports/object-store";
import type { PresenceStore } from "@xom/core/ports/presence-store";
import type { RateLimiter } from "@xom/core/ports/rate-limiter";
import type { Recorder } from "@xom/core/ports/recorder";
import type { RewardCapStore } from "@xom/core/ports/reward-cap-store";
import type { TokenSigner } from "@xom/core/ports/token-signer";
import type { UserTopic } from "@xom/core/ports/user-topic";
import { wallClock } from "#src/clock/wall-clock.ts";
import { HttpCollabGateway } from "#src/collab-gateway/http.ts";
import { UnreachableCollabGateway } from "#src/collab-gateway/unreachable.ts";
import { type AppEnv, appEnv, type Env, isLocal, need, requireSecret } from "#src/env.ts";
import { MemoryEventBus } from "#src/event-bus/memory.ts";
import { RedisEventBus, type RedisEventBusOptions } from "#src/event-bus/redis.ts";
import { FakeHumanCheck } from "#src/human-check/fake.ts";
import { TurnstileHumanCheck } from "#src/human-check/turnstile.ts";
import { FakeIdentityProvider } from "#src/identity/fake.ts";
import { GoogleIdentityProvider } from "#src/identity/google.ts";
import { randomIds } from "#src/ids/id-generator.ts";
import { BullMqJobQueue } from "#src/job-queue/bullmq.ts";
import { MemoryJobQueue } from "#src/job-queue/memory.ts";
import { ConsoleMailer } from "#src/mailer/console.ts";
import { ResendMailer } from "#src/mailer/resend.ts";
import { FakeMediaProvider } from "#src/media/fake.ts";
import { LiveKitMediaProvider } from "#src/media/livekit.ts";
import { FakeNotifier } from "#src/notifier/fake.ts";
import { WebPushNotifier } from "#src/notifier/web-push.ts";
import { DiskObjectStore } from "#src/object-store/disk.ts";
import { R2ObjectStore } from "#src/object-store/r2.ts";
import { MemoryPresenceStore } from "#src/presence/memory.ts";
import { RedisPresenceStore } from "#src/presence/redis.ts";
import { MemoryRateLimiter } from "#src/rate-limiter/memory.ts";
import { RedisRateLimiter } from "#src/rate-limiter/redis.ts";
import { FakeRecorder } from "#src/recorder/fake.ts";
import { LiveKitRecorder } from "#src/recorder/livekit.ts";
import { SharedRedis } from "#src/redis/client.ts";
import { MemoryRewardCapStore } from "#src/reward-cap-store/memory.ts";
import { RedisRewardCapStore } from "#src/reward-cap-store/redis.ts";
import { accessTokenSignerFromEnv } from "#src/token-signer/eddsa.ts";
import { MemoryUserTopic } from "#src/user-topic/memory.ts";
import { RedisUserTopic } from "#src/user-topic/redis.ts";

export type Closable = { close(): Promise<void> };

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

export function createNotifier(env: Env): Notifier {
  if (isLocal(env)) return new FakeNotifier();
  return new WebPushNotifier({
    publicKey: need(env, "VAPID_PUBLIC_KEY", "when APP_ENV=production"),
    privateKey: need(env, "VAPID_PRIVATE_KEY", "when APP_ENV=production"),
    subject: need(env, "VAPID_SUBJECT", "when APP_ENV=production"),
  });
}

export function createPresenceStore(
  env: Env,
  clock: Clock = wallClock,
  redis?: SharedRedis,
): PresenceStore & Partial<Closable> {
  if (env.REDIS_URL)
    return new RedisPresenceStore(redis ?? new SharedRedis(env.REDIS_URL), redis === undefined);
  if (!isLocal(env)) throw new Error("REDIS_URL is required for presence when APP_ENV is production");
  return new MemoryPresenceStore(clock);
}

export function createHumanCheck(env: Env): HumanCheck {
  const secretKey = env.TURNSTILE_SECRET_KEY;
  if (secretKey) return new TurnstileHumanCheck({ secretKey });
  if (!isLocal(env)) throw new Error("TURNSTILE_SECRET_KEY is required when APP_ENV is production");
  return new FakeHumanCheck();
}

function liveKitOptions(env: Env) {
  const names = ["LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"] as const;
  const set = names.filter((n) => env[n]);
  if (set.length === 0) {
    if (!isLocal(env))
      throw new Error(
        "LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET are required when APP_ENV is production",
      );
    return null;
  }
  return {
    url: need(
      env,
      "LIVEKIT_URL",
      "when LiveKit is configured (set all of LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET)",
    ),
    apiKey: need(
      env,
      "LIVEKIT_API_KEY",
      "when LiveKit is configured (set all of LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET)",
    ),
    apiSecret: need(
      env,
      "LIVEKIT_API_SECRET",
      "when LiveKit is configured (set all of LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET)",
    ),
  };
}

export function createMedia(env: Env): MediaProvider {
  const options = liveKitOptions(env);
  return options ? new LiveKitMediaProvider(options) : new FakeMediaProvider();
}

export function createRecorder(env: Env): Recorder {
  const options = liveKitOptions(env);
  if (options) {
    if (env.OBJECT_STORE !== "r2") throw new Error("LiveKit recording requires OBJECT_STORE=r2");
    if (!isLocal(env) && !["https:", "wss:"].includes(new URL(options.url).protocol)) {
      throw new Error("Recording requires a secure LiveKit URL in production");
    }
    return new LiveKitRecorder(
      options,
      r2Options(env, "R2_BUCKET"),
      need(env, "WEB_ORIGIN", "for the recording layout"),
    );
  }
  if (env.OBJECT_STORE !== "disk") throw new Error("Fake recording requires OBJECT_STORE=disk");
  return new FakeRecorder(createDiskObjectStore(env, wallClock));
}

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

export function createR2ObjectStore(
  env: Env,
  clock: Clock = wallClock,
  bucketEnv = "R2_BUCKET",
): R2ObjectStore {
  return new R2ObjectStore({ ...r2Options(env, bucketEnv), clock });
}

function r2Options(env: Env, bucketEnv: string) {
  const accountId = need(env, "R2_ACCOUNT_ID", "when OBJECT_STORE=r2");
  const accessKeyId = need(env, "R2_ACCESS_KEY_ID", "when OBJECT_STORE=r2");
  const secretAccessKey = requireSecret(env, "R2_SECRET_ACCESS_KEY");
  const bucket = need(env, bucketEnv, `when using R2 (${bucketEnv})`);
  if (env.R2_BUCKET?.trim() && env.R2_ASSETS_BUCKET?.trim() === env.R2_BUCKET.trim()) {
    throw new Error("R2_ASSETS_BUCKET must differ from R2_BUCKET");
  }
  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    ...(env.R2_ENDPOINT ? { endpoint: env.R2_ENDPOINT } : {}),
  };
}

function createDiskObjectStore(env: Env, clock: Clock): DiskObjectStore {
  if (!isLocal(env))
    throw new Error("OBJECT_STORE=disk is only allowed when APP_ENV is dev or test (stores files locally)");
  const secret = requireSecret(env, "OBJECT_STORE_SECRET");
  const baseDir = env.OBJECT_STORE_DIR || ".data/objects";
  const apiOrigin = env.API_ORIGIN || "http://localhost:3001";
  return new DiskObjectStore({ baseDir, apiOrigin, secret, clock });
}

export function createObjectStore(env: Env, clock: Clock): ObjectStore {
  const kind = need(env, "OBJECT_STORE", "(disk | r2); there is no default");
  if (kind === "disk") return createDiskObjectStore(env, clock);
  if (kind === "r2") {
    return createR2ObjectStore(env, clock);
  }
  throw new Error(`Unknown OBJECT_STORE "${kind}" (expected disk or r2)`);
}

export function createRateLimiter(
  env: Env,
  clock: Clock = wallClock,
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

export function createRewardCapStore(
  env: Env,
  clock: Clock = wallClock,
  redis?: SharedRedis,
): RewardCapStore & Partial<Closable> {
  if (redis) return new RedisRewardCapStore(redis, false);
  const kind = env.EVENT_BUS ?? (isLocal(env) ? "memory" : undefined);
  if (kind === "redis") {
    const url = need(env, "REDIS_URL", "when EVENT_BUS=redis");
    return new RedisRewardCapStore(new SharedRedis(url), true);
  }
  if (!isLocal(env)) {
    throw new Error("REDIS_URL is required for reward caps when APP_ENV is production");
  }
  return new MemoryRewardCapStore(clock);
}

export function createEventBus(
  env: Env,
  redis?: SharedRedis,
  options: Pick<RedisEventBusOptions, "sleepWhenIdle"> = {},
): EventBus & Partial<Closable> {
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
    return new RedisEventBus(redis ?? new SharedRedis(url), {
      ...options,
      ownsRedis: redis === undefined,
    });
  }
  throw new Error(`Unknown EVENT_BUS "${kind}" (expected memory or redis)`);
}

export function createUserTopic(env: Env, redis?: SharedRedis): UserTopic & Partial<Closable> {
  const kind = env.USER_TOPIC ?? (env.REDIS_URL ? "redis" : isLocal(env) ? "memory" : undefined);
  if (!kind) need(env, "USER_TOPIC", "(memory | redis); there is no default without Redis in production");
  if (kind === "memory") {
    if (!isLocal(env)) throw new Error("USER_TOPIC=memory is only allowed when APP_ENV is dev or test");
    return new MemoryUserTopic();
  }
  if (kind === "redis") {
    const url = need(env, "REDIS_URL", "when USER_TOPIC=redis");
    return new RedisUserTopic(redis ?? new SharedRedis(url), redis === undefined);
  }
  throw new Error(`Unknown USER_TOPIC "${kind}" (expected memory or redis)`);
}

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

export function createCollabGateway(env: Env): CollabGateway {
  const url = env.COLLAB_INTERNAL_URL;
  const secret = env.COLLAB_INTERNAL_SECRET;
  if (url && secret) return new HttpCollabGateway(url, secret);
  return new UnreachableCollabGateway();
}

export interface Adapters {
  appEnv: AppEnv;
  clock: Clock;
  ids: IdGenerator;
  mailer: Mailer;
  humanCheck: HumanCheck;
  media: MediaProvider;
  identity: IdentityProvider;
  signer: TokenSigner;
  objectStore: ObjectStore;
  rateLimiter: RateLimiter;
  collab: CollabGateway;
  eventBus: EventBus;
  userTopic: UserTopic;
  jobQueue: JobQueue;
  notifier: Notifier;
  presenceStore: PresenceStore;
  close(): Promise<void>;
}

export function createAdapters(env: Env): Adapters {
  const notifier = createNotifier(env);
  const clock = wallClock;
  const env_ = appEnv(env);
  const redis = env.REDIS_URL ? new SharedRedis(env.REDIS_URL) : undefined;
  const rateLimiter = createRateLimiter(env, clock, redis);
  const presenceStore = createPresenceStore(env, clock, redis);
  const eventBus = createEventBus(env, redis);
  const userTopic = createUserTopic(env, redis);
  const jobQueue = createJobQueue(env, redis);
  return {
    appEnv: env_,
    clock,
    ids: randomIds,
    mailer: createMailer(env),
    humanCheck: createHumanCheck(env),
    media: createMedia(env),
    identity: createIdentityProvider(env),
    signer: accessTokenSignerFromEnv(env, clock),
    objectStore: createObjectStore(env, clock),
    rateLimiter,
    collab: createCollabGateway(env),
    eventBus,
    userTopic,
    jobQueue,
    notifier,
    presenceStore,
    close: async () => {
      await Promise.all([eventBus.close?.(), userTopic.close?.(), jobQueue.close?.()]);
      await redis?.close();
    },
  };
}

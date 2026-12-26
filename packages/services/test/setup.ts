/**
 * Shared fixture for the services suites: a real Postgres database per suite (`useServices(suffix)`), fake clock/mailer/identity, a `Deps` object, and helpers.
 * TEST_DATABASE_ADMIN_URL (default postgres://localhost:5432/postgres) must be able to CREATE DATABASE.
 */
import { afterAll, beforeAll } from "bun:test";
import {
  ConsoleMailer,
  DiskObjectStore,
  EddsaTokenSigner,
  FakeClock,
  FakeCollabGateway,
  FakeHumanCheck,
  FakeIdentityProvider,
  FakeMediaProvider,
  MemoryEventBus,
  MemoryPresenceStore,
  MemoryRateLimiter,
  randomIds,
} from "@xom/adapters";
import { AppError, consumeMagicLink, DEFAULT_CONFIG, type Deps, requestMagicLink } from "#src/index.ts";
import { createDb, dropDatabaseFor, runMigrationsFor } from "#test/db.ts";

/**
 * Registers beforeAll/afterAll for one suite. `deps` is filled in by beforeAll, so read it only inside tests.
 * `suffix` must be unique per test file so files in one run do not share a database.
 */
export function useServices(suffix: string) {
  const clock = new FakeClock();
  const mailer = new ConsoleMailer(() => {});
  const identity = new FakeIdentityProvider("http://localhost/cb");
  const media = new FakeMediaProvider();
  const collab = new FakeCollabGateway();
  const objectStore = new DiskObjectStore({
    baseDir: `.data/test-services-${suffix}`,
    apiOrigin: "http://localhost:3001",
    secret: "test-object-secret-12345678901234",
    clock,
  });
  const deps = {} as Deps;
  let close: () => Promise<void>;

  beforeAll(async () => {
    const url = await runMigrationsFor(suffix);
    const c = createDb(url);
    close = c.close;
    Object.assign(deps, {
      db: c.db,
      clock,
      ids: randomIds,
      mailer,
      humanCheck: new FakeHumanCheck(),
      media,
      identity,
      signer: EddsaTokenSigner.ephemeral(clock),
      objectStore,
      rateLimiter: new MemoryRateLimiter(clock),
      presenceStore: new MemoryPresenceStore(clock),
      collab,
      eventBus: new MemoryEventBus(),
      config: {
        ...DEFAULT_CONFIG,
        webOrigin: "http://web.test",
        worldUrl: "ws://world.test/ws",
        refreshTokenSecret: "test-refresh-secret-0123456789abcdef",
        cursorSecret: "test-cursor-secret-0123456789abcdef01",
      },
    } satisfies Deps);
  });
  afterAll(async () => {
    await close?.();
    await dropDatabaseFor(suffix);
  });

  /** The `AppError` code a promise rejects with, `other:...` for anything else, or "no error". */
  async function codeOf(p: Promise<unknown>): Promise<string> {
    try {
      await p;
    } catch (e) {
      return e instanceof AppError ? e.code : `other:${String(e)}`;
    }
    return "no error";
  }

  let n = 0;
  /** Sign a new user in through the magic link flow. */
  async function signUp(label = "user") {
    n++;
    const email = `${label}${n}@ex.vn`;
    await requestMagicLink(deps, { email });
    const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
    const out = await consumeMagicLink(deps, { token });
    return { ...out, email };
  }

  return { deps, clock, mailer, media, collab, identity, objectStore, signUp, codeOf };
}

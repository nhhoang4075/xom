import { createEventBus, createJobQueue, wallClock } from "@xom/adapters";
import { createDb } from "@xom/db";
import { loadConfig } from "#src/config/config.ts";
import { registerConsumers, startConsumers } from "#src/consumer.ts";
import { consumers } from "#src/consumers/index.ts";
import { repeatsCleanup, startIdempotencyCleanup } from "#src/jobs/idempotency-cleanup.ts";
import { consoleLogger } from "#src/logger.ts";

const config = loadConfig(process.env);
const { db, close } = createDb(config.databaseUrl);
// Throws at boot when staging/production has no real EVENT_BUS (never falls back to the in-memory bus there).
const bus = createEventBus(process.env);
const jobQueue = createJobQueue(process.env);
if (config.appEnv !== "production" && (process.env.EVENT_BUS ?? "memory") === "memory")
  consoleLogger.warn("EVENT_BUS=memory: only events published inside this process are seen");

const handle = await startConsumers(
  bus,
  registerConsumers(consumers),
  { db, clock: wallClock, logger: consoleLogger },
  config.consumerName,
);
const idempotencyCleanupHandle = await startIdempotencyCleanup(
  jobQueue,
  { db, clock: wallClock },
  consoleLogger,
  repeatsCleanup(config.appEnv),
);
console.log(`worker started as ${config.consumerName} (APP_ENV=${config.appEnv})`);

// One bad event must never take the worker down: log and keep consuming.
process.on("unhandledRejection", (err) => console.error("[worker] unhandled rejection", err));
process.on("uncaughtException", (err) => console.error("[worker] uncaught exception", err));

// The in-memory bus holds no socket, so keep the process alive until a signal arrives (the Redis bus holds its own sockets).
const keepAlive = setInterval(() => {}, 60_000);

let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    if (stopping) return;
    stopping = true;
    clearInterval(keepAlive);
    await Promise.all([handle.stop(), idempotencyCleanupHandle.stop()]); // waits for active event and job handlers
    await bus.close?.(); // closes the Redis connection (the in-memory bus has none)
    await jobQueue.close?.();
    await close();
    process.exit(0);
  });
}

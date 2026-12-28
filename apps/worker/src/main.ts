import {
  createEventBus,
  createJobQueue,
  createNotifier,
  createObjectStore,
  createPresenceStore,
  createRewardCapStore,
  randomIds,
  wallClock,
} from "@xom/adapters";

import { createDb } from "@xom/db";
import { startFundPublication, waitForLatestMigration } from "@xom/services";
import { loadConfig } from "#src/config/config.ts";
import { registerConsumers, startConsumers } from "#src/consumer.ts";
import { consumers } from "#src/consumers/index.ts";
import { startFileCleanup } from "#src/jobs/file-cleanup.ts";
import { startGatheringCloseJob } from "#src/jobs/gathering-close.ts";
import { repeatsCleanup, startIdempotencyCleanup } from "#src/jobs/idempotency-cleanup.ts";
import { startMeetupAttendance } from "#src/jobs/meetup-attendance.ts";
import { startMeetupRecaps } from "#src/jobs/meetup-recaps.ts";
import { startMeetupReminders } from "#src/jobs/meetup-reminder.ts";
import { startRecordingCleanup } from "#src/jobs/recording-cleanup.ts";
import { startRewardCleanup } from "#src/jobs/reward-cleanup.ts";
import { startVoteClose } from "#src/jobs/vote-close.ts";
import { consoleLogger } from "#src/logger.ts";

const config = loadConfig(process.env);
const { db, close } = createDb(config.databaseUrl);
await waitForLatestMigration({ db, logger: consoleLogger });

const notifier = createNotifier(process.env);
const presenceStore = createPresenceStore(process.env);
// Throws at boot when staging/production has no real EVENT_BUS (never falls back to the in-memory bus there).
const bus = createEventBus(process.env);
const jobQueue = createJobQueue(process.env);
const capStore = createRewardCapStore(process.env, wallClock);
const objectStore = createObjectStore(process.env, wallClock);
if (config.appEnv !== "production" && (process.env.EVENT_BUS ?? "memory") === "memory")
  consoleLogger.warn("EVENT_BUS=memory: only events published inside this process are seen");

const rewardDeps = {
  db,
  clock: wallClock,
  ids: randomIds,
  eventBus: bus,
  capStore,
  jobQueue,
  notifier,
  presenceStore,
  logger: consoleLogger,
};

const handle = await startConsumers(bus, registerConsumers(consumers), rewardDeps, config.consumerName);
const publication = startFundPublication(rewardDeps, "space.level_changed");
const gatheringCloseHandle = await startGatheringCloseJob(jobQueue, rewardDeps, consoleLogger);
const meetupAttendanceHandle = startMeetupAttendance(rewardDeps, consoleLogger);
const meetupRecapsHandle = startMeetupRecaps(rewardDeps, consoleLogger);
const voteCloseHandle = startVoteClose(rewardDeps, consoleLogger);
const meetupReminderHandle = await startMeetupReminders(jobQueue, rewardDeps, consoleLogger);
const rewardCleanupHandle = await startRewardCleanup(jobQueue, rewardDeps, consoleLogger);
const idempotencyCleanupHandle = await startIdempotencyCleanup(
  jobQueue,
  { db, clock: wallClock },
  consoleLogger,
  repeatsCleanup(config.appEnv),
);
const fileCleanupHandle = await startFileCleanup(
  jobQueue,
  { db, clock: wallClock, objectStore },
  consoleLogger,
  repeatsCleanup(config.appEnv),
);
const recordingCleanupHandle = await startRecordingCleanup(
  jobQueue,
  { db, clock: wallClock, objectStore },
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
    await Promise.all([
      handle.stop(),
      publication.stop(),
      gatheringCloseHandle.stop(),
      meetupReminderHandle.stop(),
      idempotencyCleanupHandle.stop(),
      fileCleanupHandle.stop(),
      recordingCleanupHandle.stop(),
      rewardCleanupHandle.stop(),
      meetupAttendanceHandle.stop(),
      meetupRecapsHandle.stop(),
      voteCloseHandle.stop(),
    ]);
    await bus.close?.(); // closes the Redis connection (the in-memory bus has none)
    await jobQueue.close?.();
    await capStore.close?.();
    await presenceStore.close?.();
    await close();
    process.exit(0);
  });
}

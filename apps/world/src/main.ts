import {
  createEventBus,
  createMedia,
  createNpcGateway,
  createPresenceStore,
  createRecorder,
  createUserTopic,
  RedisZoneRhythmStore,
  SharedRedis,
  wallClock,
} from "@xom/adapters";
import { createDb } from "@xom/db";
import { loadConfig } from "#src/config/config.ts";
import { startWorld } from "./server.ts";

const config = loadConfig(process.env);
const { db, close } = createDb(config.databaseUrl);
const redis = process.env.REDIS_URL ? new SharedRedis(process.env.REDIS_URL) : undefined;
const bus = createEventBus(process.env, redis, { sleepWhenIdle: true });
const userTopic = createUserTopic(process.env, redis);
const zoneRhythmStore = redis ? new RedisZoneRhythmStore(redis) : undefined;
const presenceStore = createPresenceStore(process.env, wallClock, redis);
const media = createMedia(process.env);
const recorder = createRecorder(process.env);
if (config.appEnv !== "production" && (process.env.EVENT_BUS ?? "memory") === "memory")
  console.warn("[world] EVENT_BUS=memory: BusEvents are isolated to this process");
const world = await startWorld({
  config,
  npcAssistant: process.env.AI_GATEWAY_API_KEY
    ? createNpcGateway(process.env.AI_GATEWAY_API_KEY, process.env.NPC_MODEL || undefined)
    : undefined,
  db,
  clock: wallClock,
  media,
  presenceStore,
  recorder,
  bus,
  userTopic,
  zoneRhythmStore,
});
console.log(`world listening on :${world.port} (APP_ENV=${config.appEnv})`);

process.on("unhandledRejection", (err) => console.error("[world] unhandled rejection", err));
process.on("uncaughtException", (err) => console.error("[world] uncaught exception", err));

let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    if (stopping) return;
    stopping = true;
    await world.shutdown();
    await Promise.all([bus.close?.(), userTopic.close?.()]);
    await redis?.close();
    await close();
    process.exit(0);
  });
}

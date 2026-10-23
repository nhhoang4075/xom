import { createEventBus, systemClock } from "@xom/adapters";
import { createDb } from "@xom/db";
import { loadConfig } from "#src/config/config.ts";
import { startWorld } from "./server.ts";

const config = loadConfig(process.env);
const { db, close } = createDb(config.databaseUrl);
// Throws at boot when staging/production has no real EVENT_BUS (never falls back to the in-memory bus there).
const bus = createEventBus(process.env);
if (config.appEnv !== "production" && (process.env.EVENT_BUS ?? "memory") === "memory")
  console.warn(
    "[world] EVENT_BUS=memory: member.left published by the api (another process) will not arrive",
  );
const world = await startWorld({ config, db, clock: systemClock, bus });
console.log(`world listening on :${world.port} (APP_ENV=${config.appEnv})`);

// One bad message must never take every player down: log and keep serving.
process.on("unhandledRejection", (err) => console.error("[world] unhandled rejection", err));
process.on("uncaughtException", (err) => console.error("[world] uncaught exception", err));

let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    if (stopping) return;
    stopping = true;
    await world.shutdown();
    await bus.close?.(); // closes the Redis connection (the in-memory bus has none)
    await close();
    process.exit(0);
  });
}

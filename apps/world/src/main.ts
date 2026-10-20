import { systemClock } from "@xom/adapters";
import { createDb } from "@xom/db";
import { loadConfig } from "#src/config/config.ts";
import { startWorld } from "./server.ts";

const config = loadConfig(process.env);
const { db, close } = createDb(config.databaseUrl);
const world = await startWorld({ config, db, clock: systemClock });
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
    await close();
    process.exit(0);
  });
}

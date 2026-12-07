import { createEventBus, createMedia, wallClock } from "@xom/adapters";
import { createDb } from "@xom/db";
import { loadConfig } from "#src/config/config.ts";
import { startWorld } from "./server.ts";

const config = loadConfig(process.env);
const { db, close } = createDb(config.databaseUrl);
const bus = createEventBus(process.env);
const media = createMedia(process.env);
if (config.appEnv !== "production" && (process.env.EVENT_BUS ?? "memory") === "memory")
  console.warn(
    "[world] EVENT_BUS=memory: member.left published by the api (another process) will not arrive",
  );
const world = await startWorld({ config, db, clock: wallClock, media, bus });
console.log(`world listening on :${world.port} (APP_ENV=${config.appEnv})`);

process.on("unhandledRejection", (err) => console.error("[world] unhandled rejection", err));
process.on("uncaughtException", (err) => console.error("[world] uncaught exception", err));

let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    if (stopping) return;
    stopping = true;
    await world.shutdown();
    await bus.close?.();
    await close();
    process.exit(0);
  });
}

import { createConsoleLogger } from "@xom/adapters";
import { startFundPublication } from "@xom/services";
import { buildFromEnv, createApp } from "./app.ts";

const { config, deps, close } = buildFromEnv();
if (config.appEnv !== "production" && (process.env.EVENT_BUS ?? "memory") === "memory")
  console.warn("[api] EVENT_BUS=memory: member.left will not reach the world, which runs in another process");
const app = await createApp(config, deps);
await app.listen(config.port);
const publication = startFundPublication({ ...deps, logger: createConsoleLogger("api") }, "wallet.changed");
console.log(`api listening on :${config.port} (APP_ENV=${config.appEnv})`);

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    await app.close();
    await publication.stop();
    await close();
    process.exit(0);
  });
}

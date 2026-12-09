import { loadConfig } from "#src/config/config.ts";
import { refuseEveryConnection, startCollab } from "#src/server.ts";

const config = loadConfig(process.env);
const collab = startCollab({ port: config.port, hooks: refuseEveryConnection });
console.log(`collab listening on :${collab.port} (APP_ENV=${config.appEnv})`);

let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    if (stopping) return;
    stopping = true;
    await collab.shutdown();
    process.exit(0);
  });
}

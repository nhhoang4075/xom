import { buildFromEnv, createApp } from "./app.ts";

const { config, deps, close } = buildFromEnv();
const app = await createApp(config, deps);
await app.listen(config.port);
console.log(`api listening on :${config.port} (APP_ENV=${config.appEnv})`);

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    await app.close();
    await close();
    process.exit(0);
  });
}

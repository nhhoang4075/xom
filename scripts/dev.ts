// `bun run dev`: starts apps/api, apps/world and apps/web together for local development.
// Safe defaults for a laptop (APP_ENV=dev, fake Google login, magic links printed in the api log); anything
// already set in the environment (or .env, which Bun loads) wins. Needs Postgres and migrated DATABASE_URL:
//   createdb xom_dev && DATABASE_URL=postgresql://localhost:5432/xom_dev bun run db:migrate
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const apiPort = process.env.API_PORT ?? "3001";
const worldPort = process.env.WORLD_PORT ?? "3002";
const webPort = process.env.WEB_PORT ?? "3000";

const env: Record<string, string> = {
  APP_ENV: "dev",
  IDENTITY: "fake",
  MAILER: "console",
  DATABASE_URL: "postgresql://localhost:5432/xom_dev",
  SESSION_SECRET: "dev-session-secret-0123456789abcdef",
  CONNECTION_TOKEN_SECRET: "dev-connection-secret-0123456789abcdef",
  API_PORT: apiPort,
  WORLD_PORT: worldPort,
  WEB_PORT: webPort,
  WEB_ORIGIN: `http://localhost:${webPort}`,
  WORLD_URL: `ws://localhost:${worldPort}/ws`,
  GOOGLE_REDIRECT_URI: `http://localhost:${apiPort}/v1/auth/google/callback`,
  NEXT_PUBLIC_API_URL: `http://localhost:${apiPort}`,
};
for (const [k, v] of Object.entries(env)) env[k] = process.env[k] ?? v;

const apps = [
  // api runs from the repo root: Bun reads experimentalDecorators from the cwd's tsconfig.json (the root one has it)
  { name: "api", dir: ".", cmd: ["bun", "apps/api/src/main.ts"] },
  { name: "world", dir: "apps/world", cmd: ["bun", "src/main.ts"] },
  { name: "web", dir: "apps/web", cmd: ["bunx", "next", "dev", "--port", webPort] },
];

const procs = apps.map((app) => {
  const proc = Bun.spawn(app.cmd, {
    cwd: join(root, app.dir),
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  for (const stream of [proc.stdout, proc.stderr]) {
    void (async () => {
      const decoder = new TextDecoder();
      let rest = "";
      for await (const chunk of stream) {
        rest += decoder.decode(chunk, { stream: true });
        const lines = rest.split("\n");
        rest = lines.pop() ?? "";
        for (const line of lines) console.log(`[${app.name}] ${line}`);
      }
    })();
  }
  return { app, proc };
});

console.log(
  `web http://localhost:${webPort} · api http://localhost:${apiPort} · world ws://localhost:${worldPort}`,
);

let stopping = false;
function stop(code: number) {
  if (stopping) return;
  stopping = true;
  for (const { proc } of procs) proc.kill();
  setTimeout(() => process.exit(code), 500);
}
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => stop(0));
// if one app dies the setup is broken: stop the rest instead of leaving a half-working stack
for (const { app, proc } of procs) {
  void proc.exited.then((code) => {
    if (!stopping) console.error(`[dev] ${app.name} exited with code ${code}`);
    stop(code === 0 ? 0 : 1);
  });
}

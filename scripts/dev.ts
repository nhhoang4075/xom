// `bun run dev`: starts apps/api, apps/world and apps/web together for local development.
// Safe defaults for a laptop (APP_ENV=dev, fake Google login, magic links printed in the api log); anything
// already set in the environment (or .env, which Bun loads) wins. Needs Postgres and migrated DATABASE_URL:
//   createdb xom_dev && bun run db:migrate   (reads DATABASE_URL from the root .env or the environment)
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const apiPort = process.env.API_PORT ?? "3001";
const worldPort = process.env.WORLD_PORT ?? "3002";
const webPort = process.env.WEB_PORT ?? "3000";
const mailboxPort = Number(process.env.DEV_MAILBOX_PORT ?? "3009");

const env: Record<string, string> = {
  APP_ENV: "dev",
  IDENTITY: "fake",
  MAILER: "console",
  OBJECT_STORE: "disk",
  OBJECT_STORE_SECRET: "dev-object-store-secret-0123456789abcdef",
  OBJECT_STORE_DIR: ".data/objects",
  API_ORIGIN: `http://localhost:${apiPort}`,
  PUBLIC_FILES_URL: `http://localhost:${apiPort}/dev/objects`,
  DATABASE_URL: "postgresql://localhost:5432/xom_dev",
  // ACCESS_TOKEN_KEYS unset: the api signs AccessTokens with an ephemeral Ed25519 key (dev/test only)
  REFRESH_TOKEN_SECRET: "dev-refresh-token-secret-0123456789abcdef",
  CURSOR_SECRET: "dev-cursor-secret-0123456789abcdef0123",
  API_PORT: apiPort,
  WORLD_PORT: worldPort,
  WEB_PORT: webPort,
  WEB_ORIGIN: `http://localhost:${webPort}`,
  WORLD_URL: `ws://localhost:${worldPort}/ws`,
  GOOGLE_REDIRECT_URI: `http://localhost:${apiPort}/v1/auth/google/callback`,
  NEXT_PUBLIC_API_URL: `http://localhost:${apiPort}`,
  NEXT_PUBLIC_FILES_URL: `http://localhost:${apiPort}/dev/objects`,
};
for (const [k, v] of Object.entries(env)) env[k] = process.env[k] ?? v;

const apps = [
  // api runs from the repo root: Bun reads experimentalDecorators from the cwd's tsconfig.json (the root one has it)
  { name: "api", dir: ".", cmd: ["bun", "apps/api/src/main.ts"] },
  { name: "world", dir: "apps/world", cmd: ["bun", "src/main.ts"] },
  { name: "web", dir: "apps/web", cmd: ["bunx", "next", "dev", "--port", webPort] },
];

// ---------- dev mailbox: magic links from the api log, shown on a local page ----------
// Lives only in this dev script (MAILER=console prints the links); nothing of it exists in a deployed app.

interface DevMail {
  to: string;
  url: string;
  at: Date;
}
const mails: DevMail[] = [];
// biome-ignore lint/suspicious/noControlCharactersInRegex: strips ANSI colour codes from the log line
const ANSI = /\x1b\[[0-9;]*m/g;
const MAIL_LINE = /\[mail\] magic link for (\S+): (\S+)/;

function catchMail(line: string) {
  const m = MAIL_LINE.exec(line.replace(ANSI, ""));
  if (!m?.[1] || !m[2]) return;
  mails.unshift({ to: m[1], url: m[2], at: new Date() });
  mails.length = Math.min(mails.length, 50);
}

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c,
  );

function mailboxPage(): string {
  const rows = mails
    .map(
      (m) =>
        `<li><div><b>${esc(m.to)}</b><time>${m.at.toLocaleTimeString("vi-VN")}</time></div>` +
        `<a href="${esc(m.url)}">${esc(m.url)}</a></li>`,
    )
    .join("");
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hộp thư dev</title><meta http-equiv="refresh" content="3">
<style>:root{color-scheme:light dark}body{font:15px/1.5 system-ui,sans-serif;max-width:760px;margin:32px auto;padding:0 16px}
h1{font-size:22px;margin:0 0 4px}p{color:GrayText;margin:0 0 20px}ul{list-style:none;padding:0;margin:0}
li{border:1px solid color-mix(in srgb,CanvasText 15%,transparent);border-radius:10px;padding:12px 14px;margin-bottom:10px}
li div{display:flex;justify-content:space-between;margin-bottom:4px}time{color:GrayText;font-size:13px}
a{word-break:break-all;font-size:13px}</style></head><body>
<h1>Hộp thư dev</h1><p>Link đăng nhập mà api vừa "gửi" (MAILER=console). Mới nhất ở trên, mỗi link dùng một lần, hết hạn sau 15 phút. Trang tự tải lại mỗi 3 giây.</p>
${rows ? `<ul>${rows}</ul>` : "<p>Chưa có thư nào. Gửi link đăng nhập ở trang web rồi quay lại đây.</p>"}
</body></html>`;
}

const mailbox = Bun.serve({
  port: mailboxPort,
  hostname: "127.0.0.1",
  fetch: () => new Response(mailboxPage(), { headers: { "content-type": "text/html; charset=utf-8" } }),
});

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
        for (const line of lines) {
          console.log(`[${app.name}] ${line}`);
          if (app.name === "api") catchMail(line);
        }
      }
    })();
  }
  return { app, proc };
});

console.log(
  `web http://localhost:${webPort} · api http://localhost:${apiPort} · world ws://localhost:${worldPort} · hộp thư dev http://localhost:${mailboxPort}`,
);

let stopping = false;
function stop(code: number) {
  if (stopping) return;
  stopping = true;
  for (const { proc } of procs) proc.kill();
  void mailbox.stop(true);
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

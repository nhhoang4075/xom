import { existsSync } from "node:fs";
import { dirname, join, normalize, resolve } from "node:path";
import { $ } from "bun";

const root = resolve(import.meta.dir, "..");
const designDir = join(root, "design");
const exportFile = join(designDir, "collision-export.team_office.json");
const commonGit = resolve(root, (await $`git rev-parse --git-common-dir`.cwd(root).text()).trim());
const assetsDir = [join(root, "assets-private"), join(dirname(commonGit), "assets-private")].find(existsSync);
const port = Number(process.env.DESIGN_PORT ?? 4399);

const STEPS: { name: string; cmd: string[] }[] = [
  { name: "gen-team-office-map", cmd: ["bun", "run", "scripts/gen-team-office-map.ts"] },
  {
    name: "format",
    cmd: ["bunx", "biome", "format", "--write", "packages/core/src/sim/maps/team-office.data.ts"],
  },
  { name: "maps:build", cmd: ["bun", "run", "maps:build"] },
];

const KEPT_FIELDS = ["tableTennisKey", "trigger", "virtual"] as const;

type SavedItem = { key?: unknown; at?: { x?: unknown; y?: unknown } } & Record<string, unknown>;

const itemId = (item: SavedItem) => `${String(item.key)}@${String(item.at?.x)},${String(item.at?.y)}`;

async function keepFields(items: SavedItem[]): Promise<SavedItem[]> {
  const previous = (await Bun.file(exportFile)
    .json()
    .catch(() => ({ items: [] }))) as { items?: SavedItem[] };
  const byId = new Map((previous.items ?? []).map((item) => [itemId(item), item]));
  return items.map((item) => {
    const old = byId.get(itemId(item));
    if (!old) return item;
    const kept = Object.fromEntries(
      KEPT_FIELDS.filter((f) => old[f] !== undefined && item[f] === undefined).map((f) => [f, old[f]]),
    );
    return { ...kept, ...item };
  });
}

async function save(body: unknown): Promise<Response> {
  const data = body as { items?: unknown; walls?: unknown; surfaces?: unknown; stairs?: unknown };
  if (!Array.isArray(data.items) || !Array.isArray(data.walls))
    return Response.json({ error: "body needs items[] and walls[]" }, { status: 400 });
  for (const key of ["surfaces", "stairs"] as const)
    if (data[key] !== undefined && !Array.isArray(data[key]))
      return Response.json({ error: `${key} must be an array` }, { status: 400 });
  const kept = { ...data, items: await keepFields(data.items as SavedItem[]) };
  await Bun.write(exportFile, `${JSON.stringify(kept, null, 1)}\n`);
  const steps: { name: string; ok: boolean; output: string }[] = [];
  for (const step of STEPS) {
    const p = Bun.spawn(step.cmd, { cwd: root, stdout: "pipe", stderr: "pipe" });
    const [out, err, code] = await Promise.all([
      new Response(p.stdout).text(),
      new Response(p.stderr).text(),
      p.exited,
    ]);
    steps.push({ name: step.name, ok: code === 0, output: (err || out).trim().slice(-400) });
    if (code !== 0) return Response.json({ steps }, { status: 500 });
  }
  return Response.json({ steps });
}

function staticFile(base: string | undefined, rest: string): Response {
  if (!base) return new Response("assets-private not found", { status: 404 });
  const file = normalize(join(base, decodeURIComponent(rest)));
  if (!file.startsWith(base)) return new Response("forbidden", { status: 403 });
  return new Response(Bun.file(file), { headers: { "cache-control": "no-store" } });
}

Bun.serve({
  port,
  hostname: "127.0.0.1",
  async fetch(req) {
    const { pathname } = new URL(req.url);
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!hosts.includes(req.headers.get("host") ?? ""))
      return new Response("forbidden host", { status: 403 });
    if (pathname === "/") return Response.redirect("/design/world-team-office.html");
    if (pathname === "/api/collision-export" && req.method === "PUT") {
      const origin = req.headers.get("origin");
      if (!origin || !hosts.includes(new URL(origin).host))
        return new Response("forbidden origin", { status: 403 });
      return save(await req.json());
    }
    if (pathname.startsWith("/design/")) return staticFile(designDir, pathname.slice("/design/".length));
    if (pathname.startsWith("/assets-private/"))
      return staticFile(assetsDir, pathname.slice("/assets-private/".length));
    return new Response("not found", { status: 404 });
  },
});
console.log(`design tool: http://127.0.0.1:${port}/`);

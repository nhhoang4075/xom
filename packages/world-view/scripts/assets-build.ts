// Exports the LimeZu Room Builder sheets the map needs into apps/web/public/world/ (dev), scaled 2x nearest (spec/12 §1.3).
// Run: bun run assets:build (from the repo root) or bun run scripts/assets-build.ts
// Source: assets-private/limezu-full (gitignored; LimeZu files must never be committed). Override with XOM_ASSETS_PRIVATE=<dir>.
// TODO(spec/12 §1.3): production upload to R2 under `world/<sheet>.png` (apps/web serves `/world/*` from public/ in dev only).
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { ART_SCALE, type SheetKey } from "#src/maps/render-map.ts";

const repoRoot = join(import.meta.dir, "../../..");
const BUILDER = "1_Interiors/16x16/Room_Builder_subfiles/";
/** Source file of each sheet under `assets-private/limezu-full/`. */
const SHEETS: Record<SheetKey, string> = {
  floors: `${BUILDER}Room_Builder_Floors_16x16.png`,
  shadows: `${BUILDER}Room_Builder_Floor_Shadows_16x16.png`,
  borders: `${BUILDER}Room_Builder_borders_16x16.png`,
  walls: `${BUILDER}Room_Builder_Walls_16x16.png`,
};

/** `assets-private` of this checkout, or of the main worktree when run from a linked git worktree. */
function findAssetsDir(): string | null {
  const candidates: string[] = [];
  if (process.env.XOM_ASSETS_PRIVATE) candidates.push(process.env.XOM_ASSETS_PRIVATE);
  candidates.push(join(repoRoot, "assets-private"));
  const common = Bun.spawnSync(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"], {
    cwd: repoRoot,
  });
  if (common.exitCode === 0) candidates.push(join(common.stdout.toString().trim(), "..", "assets-private"));
  return candidates.find((d) => existsSync(join(d, "limezu-full"))) ?? null;
}

/** Scales a PNG up by an integer factor with nearest-neighbour sampling. */
function scaleNearest(src: PNG, k: number): PNG {
  const out = new PNG({ width: src.width * k, height: src.height * k });
  for (let y = 0; y < out.height; y++)
    for (let x = 0; x < out.width; x++) {
      const s = ((Math.floor(y / k) * src.width + Math.floor(x / k)) << 2) as number;
      const d = (y * out.width + x) << 2;
      out.data[d] = src.data[s] as number;
      out.data[d + 1] = src.data[s + 1] as number;
      out.data[d + 2] = src.data[s + 2] as number;
      out.data[d + 3] = src.data[s + 3] as number;
    }
  return out;
}

const assetsDir = findAssetsDir();
if (!assetsDir) {
  console.error(
    "assets-private/limezu-full not found. Put the LimeZu files there (gitignored) or set XOM_ASSETS_PRIVATE.",
  );
  process.exit(1);
}
const outDir = join(repoRoot, "apps/web/public/world");
mkdirSync(outDir, { recursive: true });
for (const [key, rel] of Object.entries(SHEETS)) {
  const src = PNG.sync.read(Buffer.from(await Bun.file(join(assetsDir, "limezu-full", rel)).arrayBuffer()));
  const out = scaleNearest(src, ART_SCALE);
  writeFileSync(join(outDir, `${key}.png`), PNG.sync.write(out));
  console.log(`${key}.png ${src.width}x${src.height} -> ${out.width}x${out.height}`);
}

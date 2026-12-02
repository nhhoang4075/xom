// Bakes the tilesets of the team_office map into apps/web/public/world/ (dev) from the LimeZu Room Builder sheets (spec/12 §1.3, §3.1).
// Run: bun run assets:build (from the repo root) or bun run scripts/assets-build.ts
// Source: assets-private/limezu-full (gitignored; LimeZu files must never be committed). Override with XOM_ASSETS_PRIVATE=<dir>.
// Each distinct tile of src/maps/team-office.render.json is drawn from its recipe, scaled 2x nearest to 32 px, and laid out
// 16 per row with a 1 px extruded border (margin 2, spacing 2: see TILESET_MARGIN).
// TODO(spec/12 §1.3): production upload to R2 under `world/` (apps/web serves `/world/*` from public/ in dev only).
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import {
  ART_SCALE,
  BASE_LAYERS,
  type DrawOp,
  gridOf,
  type RenderMap,
  type SheetKey,
  TILESET_COLUMNS,
  TILESET_EXTRUDE,
  TILESET_MARGIN,
  TILESET_SPACING,
  tilesetFile,
} from "#src/maps/render-map.ts";
import teamOfficeJson from "#src/maps/team-office.render.json" with { type: "json" };

const map = teamOfficeJson as unknown as RenderMap;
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

/** Source-over blend of one RGBA pixel onto `dst` at byte offset `d`. */
function over(dst: Buffer, d: number, r: number, g: number, b: number, a: number): void {
  if (a === 0) return;
  const da = (dst[d + 3] as number) / 255;
  const sa = a / 255;
  const oa = sa + da * (1 - sa);
  for (const [i, v] of [r, g, b].entries())
    dst[d + i] = Math.round((v * sa + (dst[d + i] as number) * da * (1 - sa)) / oa);
  dst[d + 3] = Math.round(oa * 255);
}

const parseColor = (c: string): [number, number, number, number] => [
  Number.parseInt(c.slice(1, 3), 16),
  Number.parseInt(c.slice(3, 5), 16),
  Number.parseInt(c.slice(5, 7), 16),
  c.length > 7 ? Number.parseInt(c.slice(7, 9), 16) : 255,
];

/** Draws one tile recipe into a `size` x `size` RGBA buffer (`size` = art tile px * ART_SCALE). */
function bakeTile(ops: readonly DrawOp[], sheets: Record<SheetKey, PNG>, size: number): Buffer {
  const tile = Buffer.alloc(size * size * 4);
  const k = ART_SCALE;
  for (const op of ops) {
    if (op[0] === "fill") {
      const [, color, x, y, w, h] = op;
      const [r, g, b, a] = parseColor(color);
      for (let py = y * k; py < (y + h) * k; py++)
        for (let px = x * k; px < (x + w) * k; px++) over(tile, (py * size + px) * 4, r, g, b, a);
      continue;
    }
    const [, key, sx, sy, sw, sh, dx, dy, dw, dh] = op;
    const src = sheets[key];
    for (let py = 0; py < dh * k; py++)
      for (let px = 0; px < dw * k; px++) {
        const s =
          ((sy + Math.floor((py * sh) / (dh * k))) * src.width + sx + Math.floor((px * sw) / (dw * k))) * 4;
        over(
          tile,
          ((dy * k + py) * size + dx * k + px) * 4,
          src.data[s] as number,
          src.data[s + 1] as number,
          src.data[s + 2] as number,
          src.data[s + 3] as number,
        );
      }
  }
  return tile;
}

/** Lays tiles out `TILESET_COLUMNS` per row at `margin + col * (size + spacing)`, each with a 1 px border repeating its edge pixels (extrude). */
function layoutTileset(tiles: Buffer[], size: number): PNG {
  const stride = size + TILESET_SPACING;
  const rows = Math.max(1, Math.ceil(tiles.length / TILESET_COLUMNS));
  const out = new PNG({
    width: TILESET_MARGIN + TILESET_COLUMNS * stride,
    height: TILESET_MARGIN + rows * stride,
  });
  const e = TILESET_EXTRUDE;
  tiles.forEach((tile, i) => {
    const ox = TILESET_MARGIN + (i % TILESET_COLUMNS) * stride;
    const oy = TILESET_MARGIN + Math.floor(i / TILESET_COLUMNS) * stride;
    for (let y = -e; y < size + e; y++)
      for (let x = -e; x < size + e; x++) {
        const sx = Math.min(size - 1, Math.max(0, x));
        const sy = Math.min(size - 1, Math.max(0, y));
        tile.copy(
          out.data,
          ((oy + y) * out.width + ox + x) * 4,
          (sy * size + sx) * 4,
          (sy * size + sx) * 4 + 4,
        );
      }
  });
  return out;
}

const assetsDir = findAssetsDir();
if (!assetsDir) {
  console.error(
    "assets-private/limezu-full not found. Put the LimeZu files there (gitignored) or set XOM_ASSETS_PRIVATE.",
  );
  process.exit(1);
}
const sheets = {} as Record<SheetKey, PNG>;
for (const [key, rel] of Object.entries(SHEETS) as [SheetKey, string][])
  sheets[key] = PNG.sync.read(Buffer.from(await Bun.file(join(assetsDir, "limezu-full", rel)).arrayBuffer()));

const outDir = join(repoRoot, "apps/web/public/world");
mkdirSync(outDir, { recursive: true });
const size = 16 * ART_SCALE;
for (const layer of BASE_LAYERS) {
  const { tiles } = gridOf(map, layer);
  const png = layoutTileset(
    tiles.map((t) => bakeTile(t.ops, sheets, size)),
    size,
  );
  const file = tilesetFile(map.mapKey, layer);
  writeFileSync(join(outDir, file), PNG.sync.write(png));
  console.log(`${file}: ${tiles.length} tiles, ${png.width}x${png.height}`);
}

// TODO(spec/12-world.md §1.3, #253): production upload to R2 under `world/` (apps/web serves `/world/*` from public/ in dev only).
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PNG } from "pngjs";
import { catalogSheetFiles } from "#src/look/sheet-files.ts";
import {
  ART_SCALE,
  ART_TILE_PX,
  type DrawOp,
  itemSheetFile,
  type RenderMap,
  type SheetKey,
  TILESET_COLUMNS,
  TILESET_EXTRUDE,
  TILESET_MARGIN,
  TILESET_SPACING,
  tilesetFile,
  tilesetGrids,
} from "#src/maps/render-map.ts";
import teamOfficeJson from "#src/maps/team-office.render.json" with { type: "json" };
import {
  LOCK_SIGN_SOURCES,
  SPACE_ITEM_LOOPS,
  SPACE_ITEM_SOURCES,
  UNTRIMMED_SPACE_ITEMS,
} from "#src/scene/space-item-sources.ts";
import { bakeAvatarSheets } from "./bake-avatar-sheets.ts";
import { bakeItemSheet } from "./bake-item-sheet.ts";
import { bakeSpaceItem } from "./bake-space-item.ts";
import { compositeOver } from "./composite-pixel.ts";
import { findAssetsDir } from "./find-assets-dir.ts";
import { scalePng } from "./scale-png.ts";

const map = teamOfficeJson as unknown as RenderMap;
const repoRoot = join(import.meta.dir, "../../..");
const BUILDER = "1_Interiors/16x16/Room_Builder_subfiles/";
const SHEETS: Record<SheetKey, string> = {
  floors: `${BUILDER}Room_Builder_Floors_16x16.png`,
  shadows: `${BUILDER}Room_Builder_Floor_Shadows_16x16.png`,
  borders: `${BUILDER}Room_Builder_borders_16x16.png`,
  walls: `${BUILDER}Room_Builder_Walls_16x16.png`,
};

const parseColor = (c: string): [number, number, number, number] => [
  Number.parseInt(c.slice(1, 3), 16),
  Number.parseInt(c.slice(3, 5), 16),
  Number.parseInt(c.slice(5, 7), 16),
  c.length > 7 ? Number.parseInt(c.slice(7, 9), 16) : 255,
];

function bakeTile(ops: readonly DrawOp[], sheets: Record<SheetKey, PNG>, size: number): Buffer {
  const tile = Buffer.alloc(size * size * 4);
  const k = ART_SCALE;
  for (const op of ops) {
    if (op[0] === "fill") {
      const [, color, x, y, w, h] = op;
      const [r, g, b, a] = parseColor(color);
      for (let py = y * k; py < (y + h) * k; py++)
        for (let px = x * k; px < (x + w) * k; px++) compositeOver(tile, (py * size + px) * 4, r, g, b, a);
      continue;
    }
    const [, key, sx, sy, sw, sh, dx, dy, dw, dh] = op;
    const src = sheets[key];
    for (let py = 0; py < dh * k; py++)
      for (let px = 0; px < dw * k; px++) {
        const s =
          ((sy + Math.floor((py * sh) / (dh * k))) * src.width + sx + Math.floor((px * sw) / (dw * k))) * 4;
        compositeOver(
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

const assetsDir = findAssetsDir(repoRoot);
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
const size = ART_TILE_PX * ART_SCALE;
for (const { layer, grid } of tilesetGrids(map)) {
  const { tiles } = grid;
  const png = layoutTileset(
    tiles.map((t) => bakeTile(t.ops, sheets, size)),
    size,
  );
  const file = tilesetFile(map.mapKey, layer);
  writeFileSync(join(outDir, file), PNG.sync.write(png));
  console.log(`${file}: ${tiles.length} tiles, ${png.width}x${png.height}`);
}

const limezuRoot = join(assetsDir, "limezu-full");
const sheetCache = new Map<string, PNG>();
const loadSheet = (file: string): PNG => {
  const cached = sheetCache.get(file);
  if (cached) return cached;
  const png = PNG.sync.read(readFileSync(join(limezuRoot, file)));
  sheetCache.set(file, png);
  return png;
};
for (const kind of map.itemKinds) {
  const target = join(outDir, itemSheetFile(map.mapKey, kind.key));
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, PNG.sync.write(bakeItemSheet(kind, loadSheet)));
}
console.log(`${map.itemKinds.length} item sheets in ${join(outDir, map.mapKey, "items")}`);

const artSource = join(import.meta.dir, "../art");
const artOut = join(outDir, "art");
mkdirSync(artOut, { recursive: true });
for (const file of readdirSync(artSource).filter((f) => f.endsWith(".png"))) {
  const art = PNG.sync.read(readFileSync(join(artSource, file)));
  writeFileSync(join(artOut, file), PNG.sync.write(scalePng(art, ART_SCALE)));
}
console.log(`own art sheets in ${artOut}`);

for (const [itemKey, pieces] of Object.entries(SPACE_ITEM_SOURCES))
  writeFileSync(
    join(artOut, `${itemKey}.png`),
    PNG.sync.write(
      bakeSpaceItem(pieces, loadSheet, {
        untrimmed: itemKey in SPACE_ITEM_LOOPS || UNTRIMMED_SPACE_ITEMS.has(itemKey),
      }),
    ),
  );
console.log(`${Object.keys(SPACE_ITEM_SOURCES).length} space item sprites in ${artOut}`);

for (const [key, piece] of Object.entries(LOCK_SIGN_SOURCES))
  writeFileSync(
    join(artOut, `${key}.png`),
    PNG.sync.write(bakeSpaceItem([piece], loadSheet, { untrimmed: false })),
  );

const avatarSource = join(assetsDir, "avatars");
const avatarOut = join(outDir, "avatars");
const avatars = bakeAvatarSheets(
  catalogSheetFiles(),
  (file) => {
    const path = join(avatarSource, file);
    return existsSync(path) ? PNG.sync.read(readFileSync(path)) : null;
  },
  (file, sheet) => {
    const target = join(avatarOut, file);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, PNG.sync.write(sheet));
  },
);
console.log(`${avatars.baked.length} avatar sheets in ${avatarOut}`);
if (avatars.missing.length > 0)
  console.warn(
    `${avatars.missing.length} catalog avatar sheets have no source in ${avatarSource}, avatars that use them stay grey:\n${avatars.missing.join("\n")}`,
  );

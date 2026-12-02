import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { findAssetsDir } from "#scripts/find-assets-dir.ts";
import { catalogSheetFiles } from "#src/look/sheet-files.ts";
import {
  FRAME_HEIGHT,
  FRAME_WIDTH,
  SHEET_COLUMNS,
  SHEET_ROWS,
  SOURCE_SHEET_HEIGHT,
  SOURCE_SHEET_WIDTH,
} from "#src/look/sheet-layout.ts";

const assetsDir = findAssetsDir(join(import.meta.dir, "../../../.."));
const avatarsDir = assetsDir === null ? null : join(assetsDir, "avatars");
const present = avatarsDir !== null && existsSync(join(avatarsDir, "manifest.json"));

const SOURCE_FRAME_HEIGHT = FRAME_HEIGHT / 2;
const LAYERS = ["body", "outfit", "hair"] as const;
const FILLED_ROWS = [0, 1, 3, 4, 5, 7];
const EMPTY_ROWS = [2, 6, 8, 9, 10, 11, 12];

const filesOnDisk = () =>
  LAYERS.flatMap((layer) =>
    readdirSync(join(avatarsDir as string, layer))
      .filter((name) => name.endsWith(".png"))
      .map((name) => `${layer}/${name}`),
  ).sort();

function rowHasPixels(sheet: PNG, row: number): boolean {
  for (let y = row * SOURCE_FRAME_HEIGHT; y < (row + 1) * SOURCE_FRAME_HEIGHT; y++)
    for (let x = 0; x < sheet.width; x++) if (sheet.data[(y * sheet.width + x) * 4 + 3] !== 0) return true;
  return false;
}

describe.skipIf(!present)(
  "the wearable catalog against the Sprite Lab art (needs assets-private/avatars)",
  () => {
    test("the catalog lists exactly the sheet files on disk, one per style and variant", () => {
      expect([...catalogSheetFiles()].sort()).toEqual(filesOnDisk());
    });

    test("the sheet layout of spec/13 §3 is the one in manifest.json", () => {
      const manifest = JSON.parse(readFileSync(join(avatarsDir as string, "manifest.json"), "utf8")) as {
        sheet: { cols: number; rows: number; frame: [number, number] };
      };
      expect(manifest.sheet.cols).toBe(SHEET_COLUMNS);
      expect(manifest.sheet.rows).toBe(SHEET_ROWS);
      expect(manifest.sheet.frame).toEqual([FRAME_WIDTH / 2, FRAME_HEIGHT / 2]);
    });

    test("every sheet is 96 x 416; only the rows of spec/13 §3 that are drawn have pixels", () => {
      for (const file of filesOnDisk()) {
        const sheet = PNG.sync.read(readFileSync(join(avatarsDir as string, file)));
        expect([file, sheet.width, sheet.height]).toEqual([file, SOURCE_SHEET_WIDTH, SOURCE_SHEET_HEIGHT]);
        for (const row of EMPTY_ROWS)
          expect([file, row, rowHasPixels(sheet, row)]).toEqual([file, row, false]);
      }
    });

    test("the body sheets fill every drawn row", () => {
      for (const file of filesOnDisk().filter((f) => f.startsWith("body/"))) {
        const sheet = PNG.sync.read(readFileSync(join(avatarsDir as string, file)));
        for (const row of FILLED_ROWS)
          expect([file, row, rowHasPixels(sheet, row)]).toEqual([file, row, true]);
      }
    });
  },
);

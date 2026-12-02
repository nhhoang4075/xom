import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PNG } from "pngjs";
import { findAssetsDir } from "#scripts/find-assets-dir.ts";

const SLIDING_GLASS = "limezu-full/3_Animated_objects/16x16/spritesheets/animated_door_sliding_glass.png";
const FRAME_WIDTH = 32;
const FRAME_COUNT = 14;
const EXPORTED_OPEN_FRAME = 9;
const END_FRAME = 5;
const FULLY_OPEN_FRAME = 7;
const assetsDir = findAssetsDir(join(import.meta.dir, "../../../.."));

function frameOf(sheet: PNG, frame: number): Buffer {
  const rows: Buffer[] = [];
  for (let y = 0; y < sheet.height; y++) {
    const start = (y * sheet.width + frame * FRAME_WIDTH) * 4;
    rows.push(sheet.data.subarray(start, start + FRAME_WIDTH * 4));
  }
  return Buffer.concat(rows);
}

function opaquePixels(sheet: PNG, frame: number): number {
  const pixels = frameOf(sheet, frame);
  let count = 0;
  for (let i = 3; i < pixels.length; i += 4) if ((pixels[i] as number) > 0) count++;
  return count;
}

let cachedSheet: PNG | undefined;

function loadSheet(): PNG {
  cachedSheet ??= PNG.sync.read(readFileSync(join(assetsDir as string, SLIDING_GLASS)));
  return cachedSheet;
}

describe.skipIf(assetsDir === null)("sliding glass door sheet (needs the private LimeZu art)", () => {
  test("the sheet has 14 frames of 32 px", () => {
    expect(loadSheet().width).toBe(FRAME_COUNT * FRAME_WIDTH);
  });

  test("frame 9, the open frame of the design export, is the same picture as frame 5", () => {
    const sheet = loadSheet();
    expect(frameOf(sheet, EXPORTED_OPEN_FRAME).equals(frameOf(sheet, END_FRAME))).toBe(true);
  });

  test("the door opens up to frame 7 (fewer opaque pixels at every step) and closes again after it", () => {
    const sheet = loadSheet();
    const counts = Array.from({ length: FRAME_COUNT }, (_, frame) => opaquePixels(sheet, frame));
    for (let frame = 1; frame <= FULLY_OPEN_FRAME; frame++)
      expect(counts[frame] as number).toBeLessThan(counts[frame - 1] as number);
    for (let frame = FULLY_OPEN_FRAME + 1; frame < FRAME_COUNT; frame++)
      expect(counts[frame] as number).toBeGreaterThan(counts[frame - 1] as number);
  });
});

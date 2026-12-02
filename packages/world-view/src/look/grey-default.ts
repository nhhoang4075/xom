import { ANIMATIONS, type AnimationName, type Direction } from "#src/look/animations.ts";
import { type BakeSurface, contextOf } from "#src/look/bake.ts";
import { FRAME_HEIGHT, FRAME_WIDTH, SHEET_HEIGHT, SHEET_WIDTH } from "#src/look/sheet-layout.ts";
import { ART_SCALE } from "#src/maps/render-map.ts";

export const GREY_FILL = "#9a97a3";
export const GREY_OUTLINE = "#2a2433";

const ART_WIDTH = FRAME_WIDTH / ART_SCALE;
const ART_HEIGHT = FRAME_HEIGHT / ART_SCALE;
const HEAD_INSETS = [2, 1, 0, 0, 0, 0, 0, 0, 0, 1, 2];
const HEAD_TOP = 5;
const TORSO_TOP = 16;
const TORSO_BOTTOM = 25;
const LEGS_TOP = 26;
const FEET_BOTTOM = 30;
const EYE_ROW = 10;

const parseHex = (hex: string) =>
  [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)) as [number, number, number];

const BOB: Record<AnimationName, readonly number[]> = {
  idle: [0, 0, 1, 1],
  walk: [0, 1, 0, 0, 1, 0],
  sit: [0, 0],
  wave: [0, 0, 0, 0],
};

const EYES: Record<Direction, readonly number[]> = { down: [6, 9], left: [5], right: [10], up: [] };

function frameMask(name: AnimationName, direction: Direction, column: number): Uint8Array {
  const mask = new Uint8Array(ART_WIDTH * ART_HEIGHT);
  const fill = (x: number, y: number) => {
    if (x >= 0 && x < ART_WIDTH && y >= 0 && y < ART_HEIGHT) mask[y * ART_WIDTH + x] = 1;
  };
  const bob = BOB[name][column] ?? 0;
  HEAD_INSETS.forEach((inset, row) => {
    for (let x = 3 + inset; x <= 12 - inset; x++) fill(x, HEAD_TOP + row + bob);
  });
  for (let y = TORSO_TOP; y <= TORSO_BOTTOM; y++) for (let x = 4; x <= 11; x++) fill(x, y + bob);
  const leftRaised = name === "walk" && (column === 1 || column === 2);
  const rightRaised = name === "walk" && (column === 4 || column === 5);
  for (let y = LEGS_TOP; y <= FEET_BOTTOM; y++) {
    if (!(leftRaised && y === FEET_BOTTOM)) for (let x = 5; x <= 6; x++) fill(x, y);
    if (!(rightRaised && y === FEET_BOTTOM)) for (let x = 9; x <= 10; x++) fill(x, y);
  }
  const inside = (x: number, y: number) => x >= 0 && x < ART_WIDTH && y >= 0 && y < ART_HEIGHT;
  const filled = (x: number, y: number) => inside(x, y) && mask[y * ART_WIDTH + x] === 1;
  const outline = new Uint8Array(mask);
  for (let y = 0; y < ART_HEIGHT; y++)
    for (let x = 0; x < ART_WIDTH; x++)
      if (!filled(x, y) && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1)))
        outline[y * ART_WIDTH + x] = 2;
  for (const x of EYES[direction]) outline[(EYE_ROW + bob) * ART_WIDTH + x] = 2;
  return outline;
}

export function greySheetPixels(): Uint8ClampedArray {
  const data = new Uint8ClampedArray(SHEET_WIDTH * SHEET_HEIGHT * 4);
  const fill = parseHex(GREY_FILL);
  const outline = parseHex(GREY_OUTLINE);
  for (const name of Object.keys(ANIMATIONS) as AnimationName[]) {
    const spec = ANIMATIONS[name];
    (spec.directions as readonly Direction[]).forEach((direction, offset) => {
      for (let column = 0; column < spec.frames; column++) {
        const mask = frameMask(name, direction, column);
        for (let y = 0; y < ART_HEIGHT; y++)
          for (let x = 0; x < ART_WIDTH; x++) {
            const value = mask[y * ART_WIDTH + x];
            if (!value) continue;
            const colour = value === 1 ? fill : outline;
            for (let dy = 0; dy < ART_SCALE; dy++)
              for (let dx = 0; dx < ART_SCALE; dx++) {
                const px = column * ART_WIDTH * ART_SCALE + x * ART_SCALE + dx;
                const py = (spec.firstRow + offset) * ART_HEIGHT * ART_SCALE + y * ART_SCALE + dy;
                const at = (py * SHEET_WIDTH + px) * 4;
                data[at] = colour[0];
                data[at + 1] = colour[1];
                data[at + 2] = colour[2];
                data[at + 3] = 255;
              }
          }
      }
    });
  }
  return data;
}

export function bakeGreyDefault(createSurface: (width: number, height: number) => BakeSurface): BakeSurface {
  const surface = createSurface(SHEET_WIDTH, SHEET_HEIGHT);
  const context = contextOf(surface);
  const pixels = context.createImageData(SHEET_WIDTH, SHEET_HEIGHT);
  pixels.data.set(greySheetPixels());
  context.putImageData(pixels, 0, 0);
  return surface;
}

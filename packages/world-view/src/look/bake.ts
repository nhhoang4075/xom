import { MIRRORED_ROWS } from "#src/look/animations.ts";
import type { LayerDraw } from "#src/look/layer-plan.ts";
import { changesColours, recolourKey, recolourMapping, swapPalette } from "#src/look/palette-swap.ts";
import {
  FRAME_HEIGHT,
  FRAME_WIDTH,
  SHEET_COLUMNS,
  SHEET_HEIGHT,
  SHEET_WIDTH,
} from "#src/look/sheet-layout.ts";

export type BakeSurface = HTMLCanvasElement | OffscreenCanvas;
export type SheetImage = HTMLImageElement | ImageBitmap | HTMLCanvasElement | OffscreenCanvas;
export type BakeContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface BakeDeps {
  createSurface(width: number, height: number): BakeSurface;
  sheet(file: string): SheetImage | undefined;
}

export const PREPARED_LAYER_LIMIT = 48;

export function contextOf(surface: BakeSurface, readback = false): BakeContext {
  const context = (surface as HTMLCanvasElement).getContext(
    "2d",
    readback ? { willReadFrequently: true } : {},
  );
  if (!context) throw new Error("2d canvas context is not available");
  return context;
}

export function mirrorRightRows(data: Uint8ClampedArray): void {
  for (const [source, target] of MIRRORED_ROWS)
    for (let column = 0; column < SHEET_COLUMNS; column++)
      for (let y = 0; y < FRAME_HEIGHT; y++) {
        const sourceLine = (source * FRAME_HEIGHT + y) * SHEET_WIDTH + column * FRAME_WIDTH;
        const targetLine = (target * FRAME_HEIGHT + y) * SHEET_WIDTH + column * FRAME_WIDTH;
        for (let x = 0; x < FRAME_WIDTH; x++) {
          const from = (sourceLine + FRAME_WIDTH - 1 - x) * 4;
          data.copyWithin((targetLine + x) * 4, from, from + 4);
        }
      }
}

export class LookBaker {
  private readonly prepared = new Map<string, SheetImage>();

  constructor(
    private readonly deps: BakeDeps,
    private readonly limit = PREPARED_LAYER_LIMIT,
  ) {}

  bake(plan: readonly LayerDraw[]): BakeSurface {
    const layers = plan.map((draw) => this.prepare(draw));
    const surface = this.deps.createSurface(SHEET_WIDTH, SHEET_HEIGHT);
    const context = contextOf(surface);
    for (const layer of layers) context.drawImage(layer, 0, 0);
    return surface;
  }

  private prepare(draw: LayerDraw): SheetImage {
    const image = this.deps.sheet(draw.file);
    if (!image) throw new Error(`avatar sheet is not loaded: ${draw.file}`);
    if (image.width !== SHEET_WIDTH || image.height !== SHEET_HEIGHT)
      throw new Error(
        `avatar sheet ${draw.file} is ${image.width}x${image.height}, expected ${SHEET_WIDTH}x${SHEET_HEIGHT}`,
      );
    const mappings = recolourMapping(draw.channels);
    const recolour = changesColours(mappings);
    if (!draw.mirrorRight && !recolour) return image;
    const cacheKey = `${draw.file}|${draw.mirrorRight ? "mirror" : "plain"}|${recolourKey(draw.channels)}`;
    const cached = this.prepared.get(cacheKey);
    if (cached) {
      this.prepared.delete(cacheKey);
      this.prepared.set(cacheKey, cached);
      return cached;
    }
    const surface = this.deps.createSurface(SHEET_WIDTH, SHEET_HEIGHT);
    const context = contextOf(surface, true);
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, SHEET_WIDTH, SHEET_HEIGHT);
    if (draw.mirrorRight) mirrorRightRows(pixels.data);
    if (recolour) swapPalette(pixels.data, mappings);
    context.putImageData(pixels, 0, 0);
    this.prepared.set(cacheKey, surface);
    if (this.prepared.size > this.limit) this.prepared.delete(this.prepared.keys().next().value as string);
    return surface;
  }
}

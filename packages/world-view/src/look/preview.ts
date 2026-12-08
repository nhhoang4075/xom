import type { Look } from "@xom/protocol";
import { type BakeSurface, LookBaker, type SheetImage } from "#src/look/bake.ts";
import { fetchSheetImage } from "#src/look/fetch-sheet.ts";
import { layerPlan } from "#src/look/layer-plan.ts";

export { ANIMATIONS, animationRow, type Direction } from "#src/look/animations.ts";
export type { BakeSurface } from "#src/look/bake.ts";
export { FRAME_HEIGHT, FRAME_WIDTH } from "#src/look/sheet-layout.ts";

export type LookComposer = (look: Look) => Promise<BakeSurface | null>;

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function createLookComposer(assetBase = "/world"): LookComposer {
  const loaded = new Map<string, SheetImage>();
  const pending = new Map<string, Promise<void>>();
  const baker = new LookBaker({ createSurface: createCanvas, sheet: (file) => loaded.get(file) });

  const load = (file: string): Promise<void> => {
    const running = pending.get(file);
    if (running) return running;
    const request = fetchSheetImage(`${assetBase}/avatars/${file}`).then((image) => {
      if (image) loaded.set(file, image);
      else pending.delete(file);
    });
    pending.set(file, request);
    request.catch(() => pending.delete(file));
    return request;
  };

  return async (look) => {
    const plan = layerPlan(look);
    await Promise.all(plan.map((draw) => load(draw.file)));
    if (plan.some((draw) => !loaded.has(draw.file))) return null;
    return baker.bake(plan);
  };
}

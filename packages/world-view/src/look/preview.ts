import type { LookLayer } from "@xom/core/catalog/wearables";
import type { Look } from "@xom/protocol";
import { worldAssetUrl } from "#src/assets/asset-url.ts";
import { animationRow } from "#src/look/animations.ts";
import { type BakeSurface, contextOf, LookBaker, type SheetImage } from "#src/look/bake.ts";
import { fetchSheetImage } from "#src/look/fetch-sheet.ts";
import { layerPlan } from "#src/look/layer-plan.ts";
import { sheetFile } from "#src/look/sheet-files.ts";
import { FRAME_HEIGHT, FRAME_WIDTH } from "#src/look/sheet-layout.ts";
import { swatchColours } from "#src/look/swatch.ts";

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

export function createLookComposer(assetsUrl = ""): LookComposer {
  const loaded = new Map<string, SheetImage>();
  const pending = new Map<string, Promise<void>>();
  const baker = new LookBaker({ createSurface: createCanvas, sheet: (file) => loaded.get(file) });

  const load = (file: string): Promise<void> => {
    const running = pending.get(file);
    if (running) return running;
    const request = fetchSheetImage(worldAssetUrl(`avatars/${file}`, assetsUrl)).then((image) => {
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

export async function readSwatch(
  layer: LookLayer,
  itemKey: string,
  variant: string,
  count: number,
  assetsUrl = "",
): Promise<string[]> {
  const image = await fetchSheetImage(
    worldAssetUrl(`avatars/${sheetFile(layer, itemKey, variant)}`, assetsUrl),
  );
  if (!image) return [];
  const context = contextOf(createCanvas(FRAME_WIDTH, FRAME_HEIGHT), true);
  const top = animationRow("idle", "down") * FRAME_HEIGHT;
  context.drawImage(image, 0, top, FRAME_WIDTH, FRAME_HEIGHT, 0, 0, FRAME_WIDTH, FRAME_HEIGHT);
  return swatchColours(context.getImageData(0, 0, FRAME_WIDTH, FRAME_HEIGHT).data, count);
}

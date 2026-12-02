import type Phaser from "phaser";
import { ANIMATION_REFS, ANIMATIONS, animationFrames, animationKey } from "#src/look/animations.ts";
import type { BakeSurface } from "#src/look/bake.ts";
import { FRAME_HEIGHT, FRAME_WIDTH } from "#src/look/sheet-layout.ts";

export function createCanvasSurface(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function publishLookTexture(scene: Phaser.Scene, key: string, surface: BakeSurface): void {
  scene.textures.addSpriteSheet(key, surface as unknown as HTMLImageElement, {
    frameWidth: FRAME_WIDTH,
    frameHeight: FRAME_HEIGHT,
  });
  for (const { name, direction } of ANIMATION_REFS) {
    const spec = ANIMATIONS[name];
    scene.anims.create({
      key: animationKey(key, name, direction),
      frames: scene.anims.generateFrameNumbers(key, { frames: animationFrames(name, direction) }),
      frameRate: spec.fps,
      repeat: spec.loop ? -1 : 0,
    });
  }
}

export function retireLookTexture(scene: Phaser.Scene, key: string): void {
  for (const { name, direction } of ANIMATION_REFS) scene.anims.remove(animationKey(key, name, direction));
  scene.textures.remove(key);
}

export async function fetchSheetImage(url: string): Promise<ImageBitmap | null> {
  const response = await fetch(url);
  if (!response.ok) return null;
  return createImageBitmap(await response.blob());
}

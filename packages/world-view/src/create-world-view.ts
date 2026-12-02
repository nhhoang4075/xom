import Phaser from "phaser";
import type { RenderMap } from "#src/maps/render-map.ts";
import { WorldScene } from "#src/scene/world-scene.ts";
import type { WorldColors, WorldViewSource } from "#src/scene-input.ts";

export interface WorldViewOptions {
  parent: HTMLElement;
  map: RenderMap;
  source: WorldViewSource;
  colors: WorldColors;
  assetBase?: string;
}

export interface WorldView {
  readonly canvas: HTMLCanvasElement;
  destroy(): void;
}

export function createWorldView(options: WorldViewOptions): WorldView {
  const { parent, map, source, colors, assetBase = "/world" } = options;
  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    parent,
    backgroundColor: map.outside,
    render: { pixelArt: true, roundPixels: true },
    scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
    scene: new WorldScene({ map, source, colors, assetBase }),
  });
  const canvas = game.canvas;
  canvas.addEventListener("pointerdown", () => canvas.focus({ preventScroll: true }));
  return {
    canvas,
    destroy: () => game.destroy(true),
  };
}

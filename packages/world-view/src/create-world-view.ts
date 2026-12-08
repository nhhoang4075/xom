import type { MapData } from "@xom/core/sim";
import Phaser from "phaser";
import { collisionMapFor } from "#src/maps/collision-map-for.ts";
import type { RenderMap } from "#src/maps/render-map.ts";
import { WorldScene } from "#src/scene/world-scene.ts";
import type { ViewRect, WorldColors, WorldViewSource } from "#src/scene-input.ts";

export interface WorldViewOptions {
  parent: HTMLElement;
  map: RenderMap;
  source: WorldViewSource;
  colors: WorldColors;
  assetBase?: string;
  collision?: MapData;
  collisionDebug?: boolean;
  onTap?: (point: { x: number; y: number }) => void;
}

export interface WorldView {
  readonly canvas: HTMLCanvasElement;
  setCollisionDebug(visible: boolean): void;
  zoomIn(): void;
  zoomOut(): void;
  zoomOverview(): void;
  viewRect(): ViewRect | null;
  destroy(): void;
}

export const COLLISION_DEBUG_KEY_CODE = "Backquote";

export function createWorldView(options: WorldViewOptions): WorldView {
  const { parent, map, source, colors, assetBase = "/world", collisionDebug = false } = options;
  const collision = options.collision ?? collisionMapFor(map);
  const { onTap } = options;
  const scene = new WorldScene({ map, collision, source, colors, assetBase, collisionDebug, onTap });
  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    parent,
    backgroundColor: map.outside,
    render: { pixelArt: true, roundPixels: true },
    scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
    scene,
  });
  const canvas = game.canvas;
  canvas.addEventListener("pointerdown", () => canvas.focus({ preventScroll: true }));
  canvas.addEventListener("keydown", (event) => {
    if (event.code === COLLISION_DEBUG_KEY_CODE && !event.repeat) scene.toggleCollisionDebug();
  });
  return {
    canvas,
    setCollisionDebug: (visible) => scene.setCollisionDebug(visible),
    zoomIn: () => scene.zoomStep("in"),
    zoomOut: () => scene.zoomStep("out"),
    zoomOverview: () => scene.zoomOverview(),
    viewRect: () => scene.viewRect(),
    destroy: () => game.destroy(true),
  };
}

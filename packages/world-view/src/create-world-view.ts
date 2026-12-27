import type { MapData } from "@xom/core/sim";
import type { Look } from "@xom/protocol";
import Phaser from "phaser";
import { zoomActionForKey } from "#src/camera/zoom-gestures.ts";
import { collisionMapFor } from "#src/maps/collision-map-for.ts";
import type { RenderMap } from "#src/maps/render-map.ts";
import { WorldScene } from "#src/scene/world-scene.ts";
import type { ViewRect, WorldColors, WorldViewSource } from "#src/scene-input.ts";

export interface WorldViewOptions {
  parent: HTMLElement;
  map: RenderMap;
  source: WorldViewSource;
  colors: WorldColors;
  assetsUrl?: string;
  emoteImageUrl: (emoteKey: string) => string;
  collision?: MapData;
  collisionDebug?: boolean;
  onTap?: (point: { x: number; y: number }) => void;
}

export interface WorldView {
  readonly canvas: HTMLCanvasElement;
  setCollisionDebug(visible: boolean): void;
  preloadLook(look: Look): void;
  zoomIn(): void;
  zoomOut(): void;
  zoomNear(): void;
  viewRect(): ViewRect | null;
  pointerWorldPoint(): { x: number; y: number } | null;
  destroy(): void;
}

export const COLLISION_DEBUG_KEY_CODE = "Backquote";

export function createWorldView(options: WorldViewOptions): WorldView {
  const { parent, map, source, colors, assetsUrl = "", collisionDebug = false, emoteImageUrl } = options;
  const collision = options.collision ?? collisionMapFor(map);
  const { onTap } = options;
  const scene = new WorldScene({
    map,
    collision,
    source,
    colors,
    assetsUrl,
    emoteImageUrl,
    collisionDebug,
    onTap,
  });
  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    parent,
    backgroundColor: map.outside,
    render: { pixelArt: true, roundPixels: true },
    fps: { target: 60 },
    scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
    scene,
  });
  const canvas = game.canvas;
  canvas.addEventListener("pointerdown", () => canvas.focus({ preventScroll: true }));
  canvas.addEventListener("keydown", (event) => {
    if (event.code === COLLISION_DEBUG_KEY_CODE && !event.repeat) scene.toggleCollisionDebug();
    const action = zoomActionForKey(event.key, event.code);
    if (!action) return;
    event.preventDefault();
    if (action === "near") scene.zoomNear();
    else scene.zoomStep(action);
  });
  return {
    canvas,
    setCollisionDebug: (visible) => scene.setCollisionDebug(visible),
    preloadLook: (look) => scene.preloadLook(look),
    zoomIn: () => scene.zoomStep("in"),
    zoomOut: () => scene.zoomStep("out"),
    zoomNear: () => scene.zoomNear(),
    viewRect: () => scene.viewRect(),
    pointerWorldPoint: () => scene.pointerWorldPoint(),
    destroy: () => game.destroy(true),
  };
}

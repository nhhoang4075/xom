/** Boots the Phaser game for one map inside a parent element. */
import Phaser from "phaser";
import type { RenderMap } from "#src/maps/render-map.ts";
import { WorldScene } from "#src/scene/world-scene.ts";
import type { WorldColors, WorldViewSource } from "#src/state.ts";

/** What {@link createWorldView} needs. */
export interface WorldViewOptions {
  /** Element the canvas is added to; the game fills it. */
  parent: HTMLElement;
  map: RenderMap;
  source: WorldViewSource;
  colors: WorldColors;
  /** URL prefix of the exported sheets; default `/world`. */
  assetBase?: string;
}

/** A running world view. */
export interface WorldView {
  /** The game canvas (the caller adds role, `tabindex` and label). */
  readonly canvas: HTMLCanvasElement;
  /** Stops the game and removes the canvas. */
  destroy(): void;
}

/** Starts the world view. WebGL is required (spec/_decisions.md). */
export function createWorldView(options: WorldViewOptions): WorldView {
  const { parent, map, source, colors, assetBase = "/world" } = options;
  const game = new Phaser.Game({
    type: Phaser.WEBGL,
    parent,
    backgroundColor: map.outside,
    // pixelArt: nearest filtering; roundPixels is off by default in Phaser 4, so set it (spec/12 §3.1).
    render: { pixelArt: true, roundPixels: true },
    scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
    scene: new WorldScene({ map, source, colors, assetBase }),
  });
  // Phaser calls preventDefault() on mousedown, which stops the canvas from taking DOM focus on click. Keyboard
  // movement only works while the map has focus (spec/10-ui.md §7.1), so focus it explicitly on pointer down.
  const canvas = game.canvas;
  canvas.addEventListener("pointerdown", () => canvas.focus({ preventScroll: true }));
  return {
    canvas,
    destroy: () => game.destroy(true),
  };
}

import Phaser from "phaser";

export const FOCUS_ICON_TEXTURE_KEY = "avatar-focusing";
export const FOCUS_ICON_SIZE_PX = 22;
const GLYPH_SIZE_PX = 16;
const GLYPH_VIEW_BOX = 24;
const GLYPH_STROKE = 2;
const TEXTURE_SCALE = 2;
const HEADPHONES_PATH =
  "M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3";

export function ensureFocusIconTexture(scene: Phaser.Scene, color: string, surface: string): void {
  if (scene.textures.exists(FOCUS_ICON_TEXTURE_KEY)) return;
  const canvas = document.createElement("canvas");
  canvas.width = FOCUS_ICON_SIZE_PX * TEXTURE_SCALE;
  canvas.height = FOCUS_ICON_SIZE_PX * TEXTURE_SCALE;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  g.scale(TEXTURE_SCALE, TEXTURE_SCALE);
  const center = FOCUS_ICON_SIZE_PX / 2;
  g.fillStyle = surface;
  g.beginPath();
  g.arc(center, center, center - 0.5, 0, Math.PI * 2);
  g.fill();
  const inset = (FOCUS_ICON_SIZE_PX - GLYPH_SIZE_PX) / 2;
  g.translate(inset, inset);
  g.scale(GLYPH_SIZE_PX / GLYPH_VIEW_BOX, GLYPH_SIZE_PX / GLYPH_VIEW_BOX);
  g.strokeStyle = color;
  g.lineWidth = GLYPH_STROKE;
  g.lineCap = "round";
  g.lineJoin = "round";
  g.stroke(new Path2D(HEADPHONES_PATH));
  scene.textures.addCanvas(FOCUS_ICON_TEXTURE_KEY, canvas)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

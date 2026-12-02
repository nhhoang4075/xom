import Phaser from "phaser";

export const SHADOW_TEXTURE_KEY = "shadow-ellipse";
const SHADOW_RGB = "29, 26, 36";
const SHADOW_ALPHA = 0.22;
const TEXTURE_WIDTH = 128;
const TEXTURE_HEIGHT = 64;
const SOLID_UNTIL = 0.6;

export function ensureShadowTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(SHADOW_TEXTURE_KEY)) return;
  const canvas = document.createElement("canvas");
  canvas.width = TEXTURE_WIDTH;
  canvas.height = TEXTURE_HEIGHT;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  g.translate(TEXTURE_WIDTH / 2, TEXTURE_HEIGHT / 2);
  g.scale(1, TEXTURE_HEIGHT / TEXTURE_WIDTH);
  const gradient = g.createRadialGradient(0, 0, 0, 0, 0, TEXTURE_WIDTH / 2);
  gradient.addColorStop(0, `rgba(${SHADOW_RGB}, ${SHADOW_ALPHA})`);
  gradient.addColorStop(SOLID_UNTIL, `rgba(${SHADOW_RGB}, ${SHADOW_ALPHA})`);
  gradient.addColorStop(1, `rgba(${SHADOW_RGB}, 0)`);
  g.fillStyle = gradient;
  g.beginPath();
  g.arc(0, 0, TEXTURE_WIDTH / 2, 0, Math.PI * 2);
  g.fill();
  scene.textures.addCanvas(SHADOW_TEXTURE_KEY, canvas)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

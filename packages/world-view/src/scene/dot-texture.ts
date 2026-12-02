import Phaser from "phaser";

export const DOT_TEXTURE_KEY = "avatar-dot";
const SIZE = 32;

export function ensureDotTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists(DOT_TEXTURE_KEY)) return;
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const g = canvas.getContext("2d") as CanvasRenderingContext2D;
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 1, 0, Math.PI * 2);
  g.fill();
  scene.textures.addCanvas(DOT_TEXTURE_KEY, canvas)?.setFilter(Phaser.Textures.FilterMode.LINEAR);
}

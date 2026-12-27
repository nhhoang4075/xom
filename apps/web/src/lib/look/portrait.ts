import type { Look } from "@xom/protocol";
import { animationRow, FRAME_HEIGHT, FRAME_WIDTH } from "@xom/world-view/look";
import { composeLook } from "./compose-look.ts";

export const HEAD_CROP = { top: 8, height: 32 };
export const PORTRAIT_CROP = { top: 18, height: 32 };
const PORTRAIT_SIZE = 512;

export async function lookPortrait(look: Look, background: string): Promise<Blob> {
  const sheet = await composeLook(look);
  const canvas = document.createElement("canvas");
  canvas.width = PORTRAIT_SIZE;
  canvas.height = PORTRAIT_SIZE;
  const context = canvas.getContext("2d");
  if (!sheet || !context) throw new Error("Không tạo được ảnh chân dung.");
  context.fillStyle = background;
  context.fillRect(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);
  context.imageSmoothingEnabled = false;
  context.drawImage(
    sheet,
    0,
    animationRow("idle", "down") * FRAME_HEIGHT + PORTRAIT_CROP.top,
    FRAME_WIDTH,
    PORTRAIT_CROP.height,
    0,
    0,
    PORTRAIT_SIZE,
    PORTRAIT_SIZE,
  );
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("Không tạo được ảnh chân dung.");
  return blob;
}

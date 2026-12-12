import type { PathPoint } from "@xom/core/sim";

export type MapPreviewRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type MapPreviewViewBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export function mapPreviewPoint(
  clientX: number,
  clientY: number,
  rect: MapPreviewRect,
  viewBox: MapPreviewViewBox,
): PathPoint | null {
  if (
    ![
      clientX,
      clientY,
      rect.left,
      rect.top,
      rect.width,
      rect.height,
      viewBox.x,
      viewBox.y,
      viewBox.width,
      viewBox.height,
    ].every(Number.isFinite) ||
    rect.width <= 0 ||
    rect.height <= 0 ||
    viewBox.width <= 0 ||
    viewBox.height <= 0
  ) {
    return null;
  }

  const scale = Math.min(rect.width / viewBox.width, rect.height / viewBox.height);
  const drawnWidth = viewBox.width * scale;
  const drawnHeight = viewBox.height * scale;
  const offsetX = (rect.width - drawnWidth) / 2;
  const offsetY = (rect.height - drawnHeight) / 2;
  const localX = clientX - rect.left;
  const localY = clientY - rect.top;

  if (
    localX < offsetX ||
    localX > offsetX + drawnWidth ||
    localY < offsetY ||
    localY > offsetY + drawnHeight
  ) {
    return null;
  }

  return {
    x: viewBox.x + (localX - offsetX) / scale,
    y: viewBox.y + (localY - offsetY) / scale,
  };
}

export const PATH_DOT_SPACING_PX = 16;

export interface DotPoint {
  x: number;
  y: number;
}

export function pathDots(route: readonly DotPoint[], spacing = PATH_DOT_SPACING_PX): DotPoint[] {
  const dots: DotPoint[] = [];
  let carried = spacing;
  for (let i = route.length - 1; i > 0; i--) {
    const from = route[i] as DotPoint;
    const to = route[i - 1] as DotPoint;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    let along = spacing - carried;
    for (; along < length; along += spacing)
      dots.push({
        x: from.x + ((to.x - from.x) * along) / length,
        y: from.y + ((to.y - from.y) * along) / length,
      });
    carried = spacing - (along - length);
  }
  return dots;
}

type Point = { x: number; y: number };

export function minimapDestination(
  svg: Pick<SVGSVGElement, "getScreenCTM" | "viewBox">,
  click: Point | null,
): Point | null {
  const { x, y, width, height } = svg.viewBox.baseVal;
  if (width <= 0 || height <= 0) return null;
  if (!click) return { x: x + width / 2, y: y + height / 2 };

  const transform = svg.getScreenCTM()?.inverse();
  if (!transform) return null;
  const target = {
    x: transform.a * click.x + transform.c * click.y + transform.e,
    y: transform.b * click.x + transform.d * click.y + transform.f,
  };
  if (
    !Number.isFinite(target.x) ||
    !Number.isFinite(target.y) ||
    target.x < x ||
    target.x >= x + width ||
    target.y < y ||
    target.y >= y + height
  ) {
    return null;
  }
  return target;
}

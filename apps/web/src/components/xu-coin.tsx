export const XU_COIN_SPRITE = [
  "...oooooo...",
  "..ohhgggso..",
  ".ohhgggggso.",
  "ohgmggggmgso",
  "ohggmggmggso",
  "ohgggmmgggso",
  "ohgggmmgggso",
  "ohggmggmggso",
  "ohgmggggmgso",
  ".ohgggggsso.",
  "..osssssso..",
  "...oooooo...",
] as const;

const COLORS: Record<string, string> = {
  o: "#6b4210",
  h: "#ffe58a",
  g: "#f5b82e",
  s: "#c98a14",
  m: "#8a5a0b",
};

const PIXELS = XU_COIN_SPRITE.flatMap((row, y) =>
  [...row].flatMap((cell, x) => {
    const fill = COLORS[cell];
    return fill ? [{ key: `${x}-${y}`, x, y, fill }] : [];
  }),
);

export function XuCoin({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      shapeRendering="crispEdges"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      {PIXELS.map((pixel) => (
        <rect key={pixel.key} x={pixel.x} y={pixel.y} width="1" height="1" fill={pixel.fill} />
      ))}
    </svg>
  );
}

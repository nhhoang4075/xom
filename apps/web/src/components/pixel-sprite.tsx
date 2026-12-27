export function PixelSprite({
  rows,
  colors,
  size,
  className,
}: {
  rows: readonly string[];
  colors: Readonly<Record<string, string>>;
  size: number;
  className?: string | undefined;
}) {
  const pixels = rows.flatMap((row, y) =>
    [...row].flatMap((cell, x) => {
      const fill = colors[cell];
      return fill ? [{ key: `${x}-${y}`, x, y, fill }] : [];
    }),
  );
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
      {pixels.map((pixel) => (
        <rect key={pixel.key} x={pixel.x} y={pixel.y} width="1" height="1" fill={pixel.fill} />
      ))}
    </svg>
  );
}

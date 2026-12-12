import { type MapData, type PathPoint, TILE_PX } from "@xom/core/sim";
import type { KeyboardEvent, MouseEvent, ReactNode } from "react";
import { mapPreviewPoint } from "#src/lib/world/map-preview-point.ts";
import styles from "./map-preview.module.css";

const ZONE_TONES = ["blue", "violet", "gold", "green", "aqua", "rose"] as const;

export type MapPreviewProps = {
  map: MapData;
  height: number;
  size?: "thumb" | "hero" | "mini";
  children?: ReactNode;
  onMapClick?: (point: PathPoint) => void;
};

function floorPath(map: MapData): string {
  const runs: string[] = [];
  map.rows.forEach((row, ty) => {
    let start = -1;
    for (let tx = 0; tx <= row.length; tx++) {
      const walkable = tx < row.length && row[tx] !== "#";
      if (walkable && start < 0) start = tx;
      if (!walkable && start >= 0) {
        runs.push(
          `M${start * TILE_PX} ${ty * TILE_PX}h${(tx - start) * TILE_PX}v${TILE_PX}h${-(tx - start) * TILE_PX}z`,
        );
        start = -1;
      }
    }
  });
  return runs.join("");
}

export function MapPreview({ map, height, size = "thumb", children, onMapClick }: MapPreviewProps) {
  let minX = map.width;
  let minY = map.height;
  let maxX = -1;
  let maxY = -1;
  map.rows.forEach((row, ty) => {
    for (let tx = 0; tx < row.length; tx++) {
      if (row[tx] === "#") continue;
      minX = Math.min(minX, tx);
      maxX = Math.max(maxX, tx);
      minY = Math.min(minY, ty);
      maxY = Math.max(maxY, ty);
    }
  });
  if (maxX < 0) {
    minX = 0;
    minY = 0;
    maxX = map.width - 1;
    maxY = map.height - 1;
  }
  const width = (maxX - minX + 1) * TILE_PX;
  const tall = (maxY - minY + 1) * TILE_PX;
  const originX = minX * TILE_PX;
  const originY = minY * TILE_PX;
  const handleClick = onMapClick
    ? (event: MouseEvent<SVGSVGElement>) => {
        const { x, y, width, height } = event.currentTarget.viewBox.baseVal;
        const point = mapPreviewPoint(
          event.clientX,
          event.clientY,
          event.currentTarget.getBoundingClientRect(),
          { x, y, width, height },
        );
        if (point) onMapClick(point);
      }
    : undefined;
  const handleKeyDown = onMapClick
    ? (event: KeyboardEvent<SVGSVGElement>) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        onMapClick({ x: originX + width / 2, y: originY + tall / 2 });
      }
    : undefined;

  return (
    <div
      className={styles.frame}
      data-size={size}
      style={{ height }}
      aria-hidden={onMapClick ? undefined : true}
    >
      <svg
        className={styles.svg}
        viewBox={`${originX} ${originY} ${width} ${tall}`}
        preserveAspectRatio="xMidYMid meet"
        role={onMapClick ? "button" : "presentation"}
        aria-label={onMapClick ? "Đi tới tâm bản đồ nhỏ; dùng chuột hoặc chạm để chọn điểm khác" : undefined}
        tabIndex={onMapClick ? 0 : undefined}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
      >
        <path d={floorPath(map)} className={styles.floor} />
        {map.areas
          .filter((area) => area.unlocked)
          .map((area) => (
            <rect
              key={area.areaKey}
              x={area.bounds.tx * TILE_PX}
              y={area.bounds.ty * TILE_PX}
              width={area.bounds.tw * TILE_PX}
              height={area.bounds.th * TILE_PX}
              className={styles.area}
            />
          ))}
        {map.zones.map((zone, index) => (
          <rect
            key={zone.zoneId}
            x={zone.rect.tx * TILE_PX}
            y={zone.rect.ty * TILE_PX}
            width={zone.rect.tw * TILE_PX}
            height={zone.rect.th * TILE_PX}
            rx={8}
            className={styles.zone}
            data-tone={ZONE_TONES[index % ZONE_TONES.length]}
          />
        ))}
        {children}
      </svg>
    </div>
  );
}

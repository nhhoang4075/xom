import { type MapData, TILE_PX } from "@xom/core/sim";
import type { ReactNode } from "react";
import styles from "./map-preview.module.css";

const ZONE_TONES = ["blue", "violet", "gold", "green", "aqua", "rose"] as const;

export type MapPreviewProps = {
  map: MapData;
  height: number;
  size?: "thumb" | "hero" | "mini";
  children?: ReactNode;
};

export function MapPreview({ map, height, size = "thumb", children }: MapPreviewProps) {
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

  return (
    <div className={styles.frame} data-size={size} style={{ height }} aria-hidden="true">
      <svg
        className={styles.svg}
        viewBox={`${originX} ${originY} ${width} ${tall}`}
        preserveAspectRatio="xMidYMid meet"
        role="presentation"
      >
        <rect x={originX} y={originY} width={width} height={tall} className={styles.floor} />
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

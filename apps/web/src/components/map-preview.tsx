import { type MapData, TILE_PX } from "@xom/core/sim";
import type { ReactNode } from "react";
import { mapPreviewBox } from "#src/lib/world/minimap-point.ts";
import styles from "./map-preview.module.css";

const ZONE_TONES = ["blue", "violet", "gold", "green", "aqua", "rose"] as const;

export type MapPreviewProps = {
  map: MapData;
  height: number;
  size?: "thumb" | "hero" | "mini";
  children?: ReactNode;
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

export function MapPreview({ map, height, size = "thumb", children }: MapPreviewProps) {
  const box = mapPreviewBox(map);

  return (
    <div className={styles.frame} data-size={size} style={{ height }} aria-hidden="true">
      <svg
        className={styles.svg}
        viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
        preserveAspectRatio="xMidYMid meet"
        role="presentation"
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

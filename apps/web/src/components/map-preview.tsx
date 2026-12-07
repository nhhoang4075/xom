import { type MapData, TILE_PX } from "@xom/core/sim";
import styles from "./map-preview.module.css";

const ZONE_TONES = ["blue", "violet", "gold", "green", "aqua", "rose"] as const;

export type MapPreviewProps = {
  map: MapData;
  height: number;
  size?: "thumb" | "hero";
};

export function MapPreview({ map, height, size = "thumb" }: MapPreviewProps) {
  const width = map.width * TILE_PX;
  const tall = map.height * TILE_PX;
  const voids: string[] = [];
  map.rows.forEach((row, ty) => {
    let start = -1;
    for (let tx = 0; tx <= row.length; tx++) {
      const isVoid = row[tx] === "#";
      if (isVoid && start < 0) start = tx;
      if (!isVoid && start >= 0) {
        voids.push(
          `M${start * TILE_PX} ${ty * TILE_PX}h${(tx - start) * TILE_PX}v${TILE_PX}h${-(tx - start) * TILE_PX}z`,
        );
        start = -1;
      }
    }
  });

  return (
    <div className={styles.frame} data-size={size} style={{ height }} aria-hidden="true">
      <svg
        className={styles.svg}
        viewBox={`0 0 ${width} ${tall}`}
        preserveAspectRatio="xMidYMid meet"
        role="presentation"
      >
        <rect width={width} height={tall} className={styles.floor} />
        <path d={voids.join("")} className={styles.void} />
        {map.areas.map((area) => (
          <rect
            key={area.areaKey}
            x={area.bounds.tx * TILE_PX}
            y={area.bounds.ty * TILE_PX}
            width={area.bounds.tw * TILE_PX}
            height={area.bounds.th * TILE_PX}
            className={styles.area}
            data-locked={!area.unlocked}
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
      </svg>
    </div>
  );
}

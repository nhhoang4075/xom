"use client";

import type { WorldView } from "@xom/world-view";
import { type RefObject, useEffect, useState } from "react";
import { type MapPoint, mapPingKey, mapPingViewportPoint } from "#src/lib/world/map-ping.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import styles from "./map-ping-layer.module.css";

type Marker = MapPoint & { key: string };

function sameMarkers(previous: readonly Marker[], next: readonly Marker[]): boolean {
  return (
    previous.length === next.length &&
    previous.every((item, i) => item.key === next[i]?.key && item.x === next[i]?.x && item.y === next[i]?.y)
  );
}

export function MapPingLayer({
  model,
  viewRef,
  armed,
}: {
  model: WorldModel;
  viewRef: RefObject<WorldView | null>;
  armed: boolean;
}) {
  const [markers, setMarkers] = useState<readonly Marker[]>([]);

  useEffect(() => {
    let raf = 0;
    let last: readonly Marker[] = [];
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const view = viewRef.current;
      const rect = view?.viewRect();
      const pings = model.mapPingsAt(now);
      if (last.length === 0 && pings.length === 0) return;
      const next: Marker[] = [];
      if (view && rect) {
        const viewport = { width: view.canvas.clientWidth, height: view.canvas.clientHeight };
        for (const ping of pings) {
          const point = mapPingViewportPoint(ping, rect, viewport);
          if (point) next.push({ ...point, key: mapPingKey(ping) });
        }
      }
      if (!sameMarkers(last, next)) {
        last = next;
        setMarkers(next);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [model, viewRef]);

  return (
    <div className={styles.layer}>
      {markers.map((marker) => (
        <span
          key={marker.key}
          className={styles.marker}
          style={{ left: marker.x, top: marker.y }}
          aria-hidden="true"
        >
          ?
        </span>
      ))}
      {armed ? (
        <div className={styles.hint} role="status">
          Chọn một vị trí để ping. Esc hoặc bấm lại nút ping để huỷ.
        </div>
      ) : null}
    </div>
  );
}

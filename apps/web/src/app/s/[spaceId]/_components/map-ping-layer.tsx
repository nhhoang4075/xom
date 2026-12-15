"use client";

import type { WorldView } from "@xom/world-view";
import { type RefObject, useEffect, useRef, useState } from "react";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { effectiveEffectsVolume } from "#src/lib/world/effective-volume.ts";
import { type MapPoint, mapPingKey, mapPingViewportPoint } from "#src/lib/world/map-ping.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { playPingSound } from "#src/lib/world/play-ping-sound.ts";
import styles from "./map-ping-layer.module.css";

type Marker = MapPoint & { key: string };

const PIXEL = 4;
const SPRITE_WIDTH = 6;
const SPRITE: readonly string[] = [
  "..xx..",
  ".xrrx.",
  ".xrrx.",
  ".xrrx.",
  ".xrrx.",
  "..xx..",
  "......",
  "..xx..",
  ".xrrx.",
  "..xx..",
];

const OUTLINE_FILL = "color-mix(in srgb, var(--xom-color-danger) 45%, black)";
const BODY_FILL = "var(--xom-color-danger)";
const PIXELS = SPRITE.flatMap((row, y) =>
  [...row].flatMap((cell, x) => (cell === "." ? [] : [{ key: `${x}-${y}`, x, y, outline: cell === "x" }])),
);

function PixelMark() {
  return (
    <svg
      className={styles.sprite}
      width={SPRITE_WIDTH * PIXEL}
      height={SPRITE.length * PIXEL}
      viewBox={`0 0 ${SPRITE_WIDTH} ${SPRITE.length}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {PIXELS.map((pixel) => (
        <rect
          key={pixel.key}
          x={pixel.x}
          y={pixel.y}
          width="1"
          height="1"
          fill={pixel.outline ? OUTLINE_FILL : BODY_FILL}
        />
      ))}
    </svg>
  );
}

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
  const heard = useRef(new Set<string>());
  const [settings] = useDeviceSettings();
  const effectsVolume = useRef(effectiveEffectsVolume(settings));
  effectsVolume.current = effectiveEffectsVolume(settings);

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
      let fresh = false;
      for (const pingKey of pings.map(mapPingKey)) {
        if (!heard.current.has(pingKey)) {
          heard.current.add(pingKey);
          fresh = true;
        }
      }
      if (fresh) playPingSound(effectsVolume.current);
      if (pings.length === 0) heard.current.clear();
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
          <PixelMark />
        </span>
      ))}
      {armed ? (
        <div className={styles.hint} role="status">
          Chọn vị trí để ping
        </div>
      ) : null}
    </div>
  );
}

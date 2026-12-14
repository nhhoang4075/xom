"use client";

import { TILE_PX, templateMap } from "@xom/core/sim";
import { Button, Icon } from "@xom/ui";
import type { ViewRect, WorldView } from "@xom/world-view";
import { Minus, Plus } from "lucide-react";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { MapPreview } from "#src/components/map-preview.tsx";
import { useMediaQuery } from "#src/hooks/use-media-query.ts";
import { type MapPing, type MapPoint, mapPingKey } from "#src/lib/world/map-ping.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import surface from "./hud-surface.module.css";
import styles from "./minimap.module.css";
import { minimapDestination } from "./minimap-destination.ts";

type Dot = { id: number; x: number; y: number; self: boolean };

const REFRESH_MS = 100;
const MINIMAP_QUERY = "(min-width: 1100px)";

const sameDots = (a: readonly Dot[], b: readonly Dot[]) =>
  a.length === b.length && a.every((d, i) => d.id === b[i]?.id && d.x === b[i]?.x && d.y === b[i]?.y);

const sameRect = (a: ViewRect | null, b: ViewRect | null) =>
  a === b || (a && b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);

export function Minimap({
  model,
  templateKey,
  viewRef,
  active,
  walkEnabled,
  pingArmed,
  onDestination,
}: {
  model: WorldModel;
  templateKey: string | undefined;
  viewRef: RefObject<WorldView | null>;
  active: boolean;
  walkEnabled: boolean;
  pingArmed: boolean;
  onDestination: (point: MapPoint) => void;
}) {
  const wide = useMediaQuery(MINIMAP_QUERY);
  const running = active && wide;
  const map = useMemo(() => (templateKey ? templateMap(templateKey) : null), [templateKey]);
  const previewRef = useRef<SVGSVGElement | null>(null);
  const [dots, setDots] = useState<Dot[]>([]);
  const [frame, setFrame] = useState<ViewRect | null>(null);
  const [pings, setPings] = useState<readonly MapPing[]>([]);

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const nextPings = model.mapPingsAt(now);
      setPings((prev) => (prev === nextPings ? prev : nextPings));
      if (now - last < REFRESH_MS) return;
      last = now;
      const next = [...model.avatars.values()].map((a) => {
        const { x, y } = model.positionOf(a, Date.now());
        return { id: a.shortId, x: Math.round(x), y: Math.round(y), self: a.shortId === model.selfShortId };
      });
      setDots((prev) => (sameDots(prev, next) ? prev : next));
      const rect = viewRef.current?.viewRect() ?? null;
      setFrame((prev) => (sameRect(prev, rect) ? prev : rect));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [model, viewRef, running]);

  if (!map) return null;
  const radius = TILE_PX / 2;

  return (
    <section className={`${surface.surface} ${styles.minimap}`} aria-label="Bản đồ nhỏ">
      <div className={styles.map}>
        <MapPreview map={map} height={104} size="mini" svgRef={previewRef}>
          {frame ? (
            <rect
              className={styles.view}
              x={frame.x}
              y={frame.y}
              width={frame.width}
              height={frame.height}
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
          {dots
            .filter((d) => !d.self)
            .map((d) => (
              <circle key={d.id} className={styles.friend} cx={d.x} cy={d.y} r={radius} />
            ))}
          {dots
            .filter((d) => d.self)
            .map((d) => (
              <circle key={d.id} className={styles.self} cx={d.x} cy={d.y} r={radius * 1.3} />
            ))}
          {pings.map((ping) => (
            <text
              key={mapPingKey(ping)}
              className={styles.ping}
              x={ping.x}
              y={ping.y}
              fontSize={TILE_PX * 5}
              textAnchor="middle"
              dominantBaseline="central"
            >
              ?
            </text>
          ))}
        </MapPreview>
        <button
          type="button"
          className={styles.destination}
          aria-label={pingArmed ? "Chọn vị trí ping trên bản đồ nhỏ" : "Đi tới trên bản đồ nhỏ"}
          data-ping-armed={pingArmed || undefined}
          disabled={!running || !walkEnabled}
          onClick={(event) => {
            const preview = previewRef.current;
            if (!preview || (pingArmed && event.detail === 0)) return;
            const destination = minimapDestination(
              preview,
              event.detail === 0 ? null : { x: event.clientX, y: event.clientY },
            );
            if (!destination) return;
            onDestination(destination);
            viewRef.current?.canvas.focus();
          }}
        />
      </div>
      <div className={styles.buttons}>
        <Button
          variant="icon"
          size="sm"
          shape="pill"
          aria-label="Thu nhỏ"
          onClick={() => viewRef.current?.zoomOut()}
        >
          <Icon icon={Minus} size={16} />
        </Button>
        <Button
          variant="icon"
          size="sm"
          shape="pill"
          aria-label="Phóng to"
          onClick={() => viewRef.current?.zoomIn()}
        >
          <Icon icon={Plus} size={16} />
        </Button>
      </div>
    </section>
  );
}

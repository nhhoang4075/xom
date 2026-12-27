"use client";

import type { Look } from "@xom/protocol";
import type { WorldView } from "@xom/world-view";
import { useEffect, useRef } from "react";
import { useCollisionDebug } from "#src/hooks/use-collision-debug.ts";
import { useWorldViewSource } from "#src/hooks/use-world-view-source.ts";
import { ASSETS_URL } from "#src/lib/world/assets-url.ts";
import { emoteImageUrl } from "#src/lib/world/emote-art.ts";
import type { MapPoint } from "#src/lib/world/map-ping.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { supportsWebGl } from "#src/lib/world/webgl-support.ts";
import { readWorldColors } from "#src/lib/world/world-colors.ts";
import { MapTextAlternative } from "./map-text-alternative.tsx";
import "./world-map.css";

const mapLabel = (spaceName: string | undefined) => `Bản đồ xóm ${spaceName ?? ""}`.trim() || "Bản đồ xóm";

export function WorldMap({
  model,
  spaceName,
  templateKey,
  myLook,
  canvasRef,
  viewRef,
  onMapTap,
  onFail,
  pingArmed,
  connectionLost = false,
}: {
  model: WorldModel;
  spaceName?: string | undefined;
  templateKey: string | undefined;
  myLook?: Look | undefined;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  viewRef: React.RefObject<WorldView | null>;
  onMapTap: (point: MapPoint) => void;
  onFail: (kind: "unsupported_browser" | "load_failed") => void;
  pingArmed: boolean;
  connectionLost?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const label = useRef(mapLabel(spaceName));
  label.current = mapLabel(spaceName);
  const source = useWorldViewSource(model, connectionLost);
  const { enabled: collisionDebug, available: collisionDebugKey } = useCollisionDebug();
  const collisionDebugNow = useRef(collisionDebug);
  collisionDebugNow.current = collisionDebug;
  const collisionDebugKeyNow = useRef(collisionDebugKey);
  collisionDebugKeyNow.current = collisionDebugKey;
  const myLookNow = useRef(myLook);
  myLookNow.current = myLook;
  const onMapTapNow = useRef(onMapTap);
  onMapTapNow.current = onMapTap;
  const onFailNow = useRef(onFail);
  onFailNow.current = onFail;

  useEffect(() => {
    if (templateKey === undefined || !host.current) return;
    const parent = host.current;
    if (!supportsWebGl()) {
      onFailNow.current("unsupported_browser");
      return;
    }
    let cancelled = false;
    import("@xom/world-view")
      .then(({ createWorldView, renderMapFor }) => {
        if (cancelled) return;
        const v = createWorldView({
          parent,
          map: renderMapFor(templateKey),
          source,
          colors: readWorldColors(),
          assetsUrl: ASSETS_URL,
          emoteImageUrl,
          collisionDebug: collisionDebugNow.current,
          collisionDebugKey: collisionDebugKeyNow.current,
          onTap: (point) => onMapTapNow.current(point),
        });
        const canvas = v.canvas;
        canvas.tabIndex = 0;
        canvas.setAttribute("role", "application");
        canvas.setAttribute("aria-label", label.current);
        canvasRef.current = canvas;
        viewRef.current = v;
        if (myLookNow.current) v.preloadLook(myLookNow.current);
      })
      .catch((error: unknown) => {
        console.error("world map failed to start", error);
        if (!cancelled) onFailNow.current("load_failed");
      });
    return () => {
      cancelled = true;
      viewRef.current?.destroy();
      viewRef.current = null;
      canvasRef.current = null;
    };
  }, [templateKey, source, canvasRef, viewRef]);

  useEffect(() => {
    viewRef.current?.canvas.setAttribute("aria-label", mapLabel(spaceName));
  }, [spaceName, viewRef]);

  useEffect(() => {
    viewRef.current?.setCollisionDebug(collisionDebug);
  }, [collisionDebug, viewRef]);

  return (
    <>
      <div ref={host} className="world-map" data-ping-armed={pingArmed || undefined} />
      <MapTextAlternative model={model} />
    </>
  );
}

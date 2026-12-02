"use client";

/**
 * The map: mounts the Phaser world view (`@xom/world-view`) and gives its canvas the role, focus and label of
 * spec/10-ui.md §7.1/§7.2. The scene reads the {@link WorldModel} every frame; React only mounts and unmounts it.
 */
import type { WorldView } from "@xom/world-view";
import { useEffect, useMemo, useRef } from "react";
import { useCollisionDebug } from "#src/hooks/use-collision-debug.ts";
import type { WorldModel } from "#src/lib/world/model.ts";
import { readWorldColors } from "#src/lib/world/world-colors.ts";
import { worldViewSource } from "#src/lib/world/world-view-source.ts";
import { MapTextAlternative } from "./map-text-alternative.tsx";
import "./world-map.css";

/** Name shown to assistive technology for the map. */
const mapLabel = (spaceName: string | undefined) => `Bản đồ xóm ${spaceName ?? ""}`.trim() || "Bản đồ xóm";

export function WorldMap({
  model,
  spaceName,
  templateKey,
  canvasRef,
}: {
  model: WorldModel;
  spaceName?: string | undefined;
  /** Template of the space (`team_office` ...); picks the map to draw. Wait for it before mounting. */
  templateKey: string | undefined;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<WorldView | null>(null);
  const label = useRef(mapLabel(spaceName));
  label.current = mapLabel(spaceName);
  const source = useMemo(() => worldViewSource(model), [model]);
  const { enabled: collisionDebug } = useCollisionDebug();
  const collisionDebugNow = useRef(collisionDebug);
  collisionDebugNow.current = collisionDebug;

  useEffect(() => {
    if (templateKey === undefined || !host.current) return;
    const parent = host.current;
    let cancelled = false;
    // Phaser touches `window` on import, so it is loaded in the browser only.
    import("@xom/world-view").then(({ createWorldView, renderMapFor }) => {
      if (cancelled) return;
      const v = createWorldView({
        parent,
        map: renderMapFor(templateKey),
        source,
        colors: readWorldColors(),
        collisionDebug: collisionDebugNow.current,
      });
      const canvas = v.canvas;
      canvas.tabIndex = 0;
      canvas.setAttribute("role", "application");
      canvas.setAttribute("aria-label", label.current);
      canvasRef.current = canvas;
      view.current = v;
    });
    return () => {
      cancelled = true;
      view.current?.destroy();
      view.current = null;
      canvasRef.current = null;
    };
  }, [templateKey, source, canvasRef]);

  useEffect(() => {
    view.current?.canvas.setAttribute("aria-label", mapLabel(spaceName));
  }, [spaceName]);

  useEffect(() => {
    view.current?.setCollisionDebug(collisionDebug);
  }, [collisionDebug]);

  return (
    <>
      <div ref={host} className="world-map" />
      <MapTextAlternative model={model} />
    </>
  );
}

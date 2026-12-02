import type { ReactNode } from "react";
import "./hud.css";

export function HudFrame({
  start,
  notices,
  dock,
  panel,
}: {
  start: ReactNode;
  notices: ReactNode;
  dock: ReactNode;
  panel: ReactNode;
}) {
  return (
    <div className="hud-frame">
      <header className="hud-start">{start}</header>
      <div className="hud-notices">{notices}</div>
      <div className="hud-bottom">{dock}</div>
      {panel}
    </div>
  );
}

"use client";

import { Button, Card } from "@xom/ui";
import type { ReactNode } from "react";
import { CloseIcon } from "./hud-icons.tsx";
import { PANEL_TITLES, type PanelId } from "./side-panel-state.ts";

export function SidePanel({
  open,
  onClose,
  chat,
  people,
}: {
  open: PanelId | null;
  onClose: () => void;
  chat: ReactNode;
  people: ReactNode;
}) {
  return (
    <Card
      as="aside"
      padding="none"
      className="hud-card hud-panel"
      aria-label={open ? PANEL_TITLES[open] : undefined}
      hidden={!open}
    >
      <div className="hud-panel-header">
        <h2 className="hud-panel-title">{open ? PANEL_TITLES[open] : ""}</h2>
        <Button variant="icon" size="sm" shape="pill" aria-label="Đóng" title="Đóng (Esc)" onClick={onClose}>
          <CloseIcon />
        </Button>
      </div>
      <div className="hud-panel-body" hidden={open !== "chat"}>
        {chat}
      </div>
      <div className="hud-panel-body" hidden={open !== "people"}>
        {people}
      </div>
    </Card>
  );
}

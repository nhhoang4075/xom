"use client";

import { Badge, Button, Card } from "@xom/ui";
import type { KeyboardEvent } from "react";
import { ChatIcon, PeopleIcon } from "./hud-icons.tsx";
import { PANEL_TITLES, type PanelId } from "./side-panel-state.ts";

function moveFocusWithArrows(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  const buttons = [...e.currentTarget.querySelectorAll("button")];
  const active = document.activeElement;
  const at = active instanceof HTMLElement ? buttons.indexOf(active as HTMLButtonElement) : -1;
  if (at < 0) return;
  e.preventDefault();
  const step = e.key === "ArrowRight" ? 1 : -1;
  buttons[(at + step + buttons.length) % buttons.length]?.focus();
}

export function Dock({
  panel,
  unread,
  onToggle,
}: {
  panel: PanelId | null;
  unread: number;
  onToggle: (id: PanelId, from: HTMLElement) => void;
}) {
  const chatLabel = unread > 0 ? `${PANEL_TITLES.chat}, ${unread} tin chưa đọc` : PANEL_TITLES.chat;

  return (
    <Card
      padding="none"
      className="hud-card hud-dock"
      role="toolbar"
      aria-label="Thanh điều khiển"
      onKeyDown={moveFocusWithArrows}
    >
      <span className="hud-dock-item">
        <Button
          variant="icon"
          size="lg"
          shape="pill"
          aria-label={chatLabel}
          title={PANEL_TITLES.chat}
          aria-pressed={panel === "chat"}
          onClick={(e) => onToggle("chat", e.currentTarget)}
        >
          <ChatIcon />
        </Button>
        {unread > 0 ? (
          <Badge variant="count" count={unread} className="hud-dock-badge" aria-hidden="true" />
        ) : null}
      </span>
      <span className="hud-dock-item">
        <Button
          variant="icon"
          size="lg"
          shape="pill"
          aria-label={PANEL_TITLES.people}
          title={PANEL_TITLES.people}
          aria-pressed={panel === "people"}
          onClick={(e) => onToggle("people", e.currentTarget)}
        >
          <PeopleIcon />
        </Button>
      </span>
    </Card>
  );
}

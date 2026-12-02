"use client";

import { Badge, Button, Card } from "@xom/ui";
import type { ZoneView } from "#src/lib/world/model.ts";
import { LockIcon, UnlockIcon } from "./hud-icons.tsx";

const MODE_LABELS: Record<string, string> = {
  talk: "Trò chuyện",
  quiet: "Yên lặng",
  stage: "Sân khấu",
};

export function RoomChip({
  zone,
  peopleCount,
  onLock,
  onUnlock,
}: {
  zone: ZoneView | undefined;
  peopleCount: number;
  onLock: () => void;
  onUnlock: () => void;
}) {
  if (!zone) {
    return (
      <Card as="section" padding="none" className="hud-card hud-room" aria-label="Phòng hiện tại">
        <span className="hud-muted">Dùng phím W A S D hoặc mũi tên để đi</span>
      </Card>
    );
  }

  return (
    <Card
      as="section"
      padding="none"
      className="hud-card hud-room"
      aria-label="Phòng hiện tại"
      aria-live="polite"
    >
      <div className="hud-row">
        <strong className="hud-ellipsis" title={zone.name}>
          {zone.name}
        </strong>
        <Badge>{MODE_LABELS[zone.mode] ?? zone.mode}</Badge>
      </div>
      <div className="hud-row hud-row-between">
        <span className="hud-muted">{peopleCount} người</span>
        <Button
          size="sm"
          shape="pill"
          variant={zone.locked ? "accent" : "secondary"}
          aria-pressed={zone.locked}
          onClick={zone.locked ? onUnlock : onLock}
        >
          {zone.locked ? <LockIcon /> : <UnlockIcon />}
          Khoá phòng
        </Button>
      </div>
      <span className="sr-only">{zone.locked ? "Phòng đã khoá" : "Phòng đang mở"}</span>
    </Card>
  );
}

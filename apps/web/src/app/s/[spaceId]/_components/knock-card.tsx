"use client";

import { KNOCK_TTL_MS } from "@xom/core/rules";
import { Button, Card } from "@xom/ui";
import { type CSSProperties, useEffect } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { formatKnockSummary, handleKnockShortcut, remainingSeconds } from "#src/lib/world/map-controls.ts";

export interface KnockItem {
  userId: string;
  zoneId: string;
  displayName: string;
  photoKey: string | null;
  expiresAt: number;
}

export function KnockCard({
  knocks,
  zoneName,
  now,
  onAnswer,
}: {
  knocks: KnockItem[];
  zoneName: string;
  now: number;
  onAnswer: (userId: string, accept: boolean) => void;
}) {
  const current = knocks[0];
  const totalSeconds = KNOCK_TTL_MS / 1000;
  const secondsLeft = current ? remainingSeconds(current.expiresAt, now) : 0;
  const progressRatio = Math.max(0, Math.min(1, secondsLeft / totalSeconds));

  useEffect(() => {
    if (!current) return;
    const down = (e: KeyboardEvent) => {
      handleKnockShortcut(e, (accept) => {
        onAnswer(current.userId, accept);
      });
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [current, onAnswer]);

  if (!current) return null;

  const summary = formatKnockSummary(knocks, zoneName);

  return (
    <Card padding="none" className="hud-card hud-knock" role="alertdialog" aria-label="Yêu cầu xin vào phòng">
      <div className="hud-knock-requester">
        <Avatar
          photoKey={current.photoKey}
          displayName={current.displayName}
          userId={current.userId}
          size={32}
        />
        <strong className="hud-ellipsis" title={summary}>
          {summary}
        </strong>
      </div>
      <div
        className="hud-countdown"
        role="progressbar"
        aria-valuenow={secondsLeft}
        aria-valuemin={0}
        aria-valuemax={totalSeconds}
        aria-label="Thời gian còn lại"
      >
        <div className="hud-countdown-bar" style={{ "--hud-progress": progressRatio } as CSSProperties} />
      </div>
      <div className="hud-knock-actions">
        <Button
          size="sm"
          shape="pill"
          variant="accent"
          title="Phím tắt: Alt+Y"
          onClick={() => onAnswer(current.userId, true)}
        >
          Chấp nhận
        </Button>
        <Button
          size="sm"
          shape="pill"
          variant="secondary"
          title="Phím tắt: Alt+N"
          onClick={() => onAnswer(current.userId, false)}
        >
          Từ chối
        </Button>
      </div>
    </Card>
  );
}

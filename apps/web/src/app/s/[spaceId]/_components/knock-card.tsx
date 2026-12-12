"use client";

import { KNOCK_TTL_MS } from "@xom/core/rules";
import { Button } from "@xom/ui";
import { type CSSProperties, useEffect } from "react";
import { Avatar } from "#src/components/avatar.tsx";
import { formatKnockSummary, handleKnockShortcut, remainingSeconds } from "#src/lib/world/map-controls.ts";
import surface from "./hud/hud-surface.module.css";
import styles from "./knock-card.module.css";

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
  shortcuts = true,
  onAnswer,
}: {
  knocks: KnockItem[];
  zoneName: string;
  now: number;
  shortcuts?: boolean;
  onAnswer: (userId: string, accept: boolean) => void;
}) {
  const current = knocks[0];
  const totalSeconds = KNOCK_TTL_MS / 1000;
  const secondsLeft = current ? remainingSeconds(current.expiresAt, now) : 0;
  const progressRatio = Math.max(0, Math.min(1, secondsLeft / totalSeconds));

  useEffect(() => {
    if (!current || !shortcuts) return;
    const down = (e: KeyboardEvent) => {
      handleKnockShortcut(e, (accept) => {
        onAnswer(current.userId, accept);
      });
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [current, onAnswer, shortcuts]);

  if (!current) return null;

  const summary = formatKnockSummary(knocks, zoneName);

  return (
    <div
      className={`${surface.surface} ${styles.card}`}
      role="alertdialog"
      aria-label="Yêu cầu xin vào phòng"
    >
      <div className={styles.line}>
        <Avatar
          photoKey={current.photoKey}
          displayName={current.displayName}
          userId={current.userId}
          size={32}
        />
        <strong className={`${styles.summary} ${surface.ellipsis}`} title={summary}>
          {summary}
        </strong>
        <Button
          size="sm"
          variant="accent"
          title="Phím tắt: Alt+Y"
          onClick={() => onAnswer(current.userId, true)}
        >
          Chấp nhận
        </Button>
        <Button size="sm" title="Phím tắt: Alt+N" onClick={() => onAnswer(current.userId, false)}>
          Từ chối
        </Button>
      </div>
      <div
        className={styles.bar}
        role="progressbar"
        aria-valuenow={secondsLeft}
        aria-valuemin={0}
        aria-valuemax={totalSeconds}
        aria-label="Thời gian còn lại"
      >
        <i style={{ "--progress": progressRatio } as CSSProperties} />
      </div>
    </div>
  );
}

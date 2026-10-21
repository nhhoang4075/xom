"use client";

import { KNOCK_TTL_MS } from "@xom/core/rules";
import { useEffect } from "react";
import { formatKnockSummary, handleKnockShortcut, remainingSeconds } from "#src/lib/world/map-controls.ts";

export interface KnockItem {
  userId: string;
  zoneId: string;
  displayName: string;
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
    <div
      className="knock-card hud"
      role="alertdialog"
      aria-label="Yêu cầu xin vào phòng"
      style={{ position: "static", transform: "none", zIndex: "var(--xom-z-knock, 550)" }}
    >
      <div className="knock-summary">
        <strong>{summary}</strong>
      </div>

      <div
        className="knock-countdown"
        role="progressbar"
        aria-valuenow={secondsLeft}
        aria-valuemin={0}
        aria-valuemax={totalSeconds}
        aria-label="Thời gian còn lại"
        style={{
          height: 4,
          background: "var(--xom-color-border, #e6e6e9)",
          borderRadius: "var(--xom-radius-full, 9999px)",
          overflow: "hidden",
          margin: "4px 0 8px 0",
        }}
      >
        <div
          style={{
            height: "100%",
            width: "100%",
            background: "var(--xom-color-accent, #3d53d3)",
            transform: `scaleX(${progressRatio})`,
            transformOrigin: "left",
            transition: "transform 1s linear",
          }}
        />
      </div>

      <div className="row" style={{ gap: 8 }}>
        <button
          type="button"
          className="btn accent"
          title="Phím tắt: Alt+Y"
          onClick={() => onAnswer(current.userId, true)}
        >
          Chấp nhận
        </button>
        <button
          type="button"
          className="btn secondary"
          title="Phím tắt: Alt+N"
          onClick={() => onAnswer(current.userId, false)}
        >
          Từ chối
        </button>
      </div>
    </div>
  );
}

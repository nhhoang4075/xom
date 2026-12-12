"use client";

import {
  TABLE_TENNIS_LENGTH,
  TABLE_TENNIS_PADDLE_WIDTH,
  TABLE_TENNIS_WIDTH,
  TABLE_TENNIS_WIN_SCORE,
  type TableTennisMatch,
  type TableTennisSeat,
} from "@xom/protocol/realtime";
import { Button, Dialog } from "@xom/ui";
import { useEffect, useRef, useState } from "react";
import styles from "./table-tennis-dialog.module.css";

const AIM_INTERVAL_MS = 67;
const PADDLE_PERCENT = (TABLE_TENNIS_PADDLE_WIDTH / TABLE_TENNIS_WIDTH) * 100;
const percentX = (x: number) => `${(x / TABLE_TENNIS_WIDTH) * 100}%`;

function matchStatus(match: TableTennisMatch, seat: TableTennisSeat, connected: boolean) {
  if (!connected) return "Mất kết nối. Đang thử lại…";
  switch (match.phase) {
    case "waiting":
      return "Chờ người chơi thứ hai";
    case "serve":
      return match.serving === seat ? "Bạn sắp giao bóng" : "Đối thủ sắp giao bóng";
    case "playing":
      return "Đang chơi";
    case "paused":
      return "Đang chờ đối thủ kết nối lại";
    case "result":
      return match.winner === seat ? "Bạn thắng!" : "Đối thủ thắng!";
    case "ended":
      if (match.winner) return match.winner === seat ? "Bạn thắng!" : "Đối thủ thắng!";
      return match.departed ? "Đối thủ đã rời bàn" : "Trận đấu đã kết thúc";
  }
}

export function TableTennisDialog({
  match,
  userId,
  connected,
  onAim,
  onLeave,
  onRematch,
}: {
  match: TableTennisMatch;
  userId: string;
  connected: boolean;
  onAim: (matchId: string, x: number) => boolean;
  onLeave: () => void;
  onRematch: (matchId: string) => void;
}) {
  const seat = match.north?.userId === userId ? "north" : "south";
  const self = match[seat];
  const opponent = seat === "north" ? match.south : match.north;
  const active = connected && (match.phase === "serve" || match.phase === "playing");
  const [aim, setAim] = useState(self?.x ?? TABLE_TENNIS_WIDTH / 2);
  const target = useRef(aim);
  const lastSent = useRef<number | null>(null);
  const control = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!active) return;
    control.current?.focus();
    lastSent.current = null;
    const timer = setInterval(() => {
      const x = target.current;
      if (lastSent.current !== x && onAim(match.matchId, x)) lastSent.current = x;
    }, AIM_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [active, match.matchId, onAim]);

  const moveTo = (x: number) => {
    target.current = x;
    setAim(x);
  };
  const ballY = seat === "north" ? TABLE_TENNIS_LENGTH - match.ball.y : match.ball.y;
  const status = matchStatus(match, seat, connected);

  return (
    <Dialog
      title="Bóng bàn"
      description={`Ai đạt ${TABLE_TENNIS_WIN_SCORE} điểm trước sẽ thắng.`}
      open
      closeLabel="Rời bàn"
      onOpenChange={(open) => {
        if (!open) onLeave();
      }}
      actions={
        <>
          {match.phase === "result" ? (
            <Button onClick={() => onRematch(match.matchId)} disabled={!connected || self?.ready}>
              {self?.ready ? "Đang chờ đối thủ" : "Chơi lại"}
            </Button>
          ) : null}
          <Button variant="secondary" onClick={onLeave}>
            Rời bàn
          </Button>
        </>
      }
    >
      <div className={styles.score} aria-live="polite">
        <span>
          Bạn <strong>{self?.score ?? 0}</strong>
        </span>
        <span>
          <strong>{opponent?.score ?? 0}</strong> {opponent?.name ?? "Đối thủ"}
        </span>
      </div>
      <div className={styles.court} aria-hidden="true">
        <div className={styles.net} />
        {opponent ? (
          <div
            className={styles.paddle}
            data-side="opponent"
            style={{ left: percentX(opponent.x), width: `${PADDLE_PERCENT}%` }}
          />
        ) : null}
        <div
          className={styles.paddle}
          data-side="self"
          style={{ left: percentX(self?.x ?? TABLE_TENNIS_WIDTH / 2), width: `${PADDLE_PERCENT}%` }}
        />
        <div
          className={styles.ball}
          style={{ left: percentX(match.ball.x), top: `${(ballY / TABLE_TENNIS_LENGTH) * 100}%` }}
        />
      </div>
      <p className={styles.status} role="status">
        {status}
      </p>
      <label className={styles.control}>
        <span>Kéo để di chuyển vợt hoặc dùng phím ← →.</span>
        <input
          ref={control}
          aria-label="Vị trí vợt"
          type="range"
          min={0}
          max={TABLE_TENNIS_WIDTH}
          step={1}
          value={aim}
          disabled={!active}
          onChange={(event) => moveTo(event.currentTarget.valueAsNumber)}
          onKeyDown={(event) => {
            if (event.altKey || event.ctrlKey || event.metaKey) return;
            const direction = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
            if (!direction) return;
            event.preventDefault();
            moveTo(Math.max(0, Math.min(TABLE_TENNIS_WIDTH, target.current + direction * 60)));
          }}
        />
      </label>
    </Dialog>
  );
}

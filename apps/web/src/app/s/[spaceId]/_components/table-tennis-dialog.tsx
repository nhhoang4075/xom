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
import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import styles from "./table-tennis-dialog.module.css";

const AIM_INTERVAL_MS = 50;
const KEY_STEP = 60;
const PADDLE_HALF = TABLE_TENNIS_PADDLE_WIDTH / 2;
const PADDLE_PERCENT = (TABLE_TENNIS_PADDLE_WIDTH / TABLE_TENNIS_WIDTH) * 100;
const WIN_SLOTS = Array.from({ length: TABLE_TENNIS_WIN_SCORE }, (_, index) => index + 1);
const percentX = (x: number) => `${(x / TABLE_TENNIS_WIDTH) * 100}%`;
const clampX = (x: number) => Math.max(0, Math.min(TABLE_TENNIS_WIDTH, x));
const clampVisualX = (x: number) => Math.max(PADDLE_HALF, Math.min(TABLE_TENNIS_WIDTH - PADDLE_HALF, x));

type StatusTone = "neutral" | "win" | "warn";

function matchStatus(
  match: TableTennisMatch,
  seat: TableTennisSeat,
  connected: boolean,
): { text: string; tone: StatusTone } {
  if (!connected) return { text: "Đang kết nối lại…", tone: "warn" };
  switch (match.phase) {
    case "waiting":
      return { text: "Chờ đối thủ", tone: "neutral" };
    case "serve":
      return { text: match.serving === seat ? "Bạn giao" : "Đối thủ giao", tone: "neutral" };
    case "playing":
      return { text: "", tone: "neutral" };
    case "paused":
      return { text: "Tạm dừng", tone: "warn" };
    case "result":
    case "ended":
      if (match.winner)
        return match.winner === seat
          ? { text: "Bạn thắng", tone: "win" }
          : { text: "Đối thủ thắng", tone: "neutral" };
      return { text: match.departed ? "Đối thủ rời bàn" : "Hết trận", tone: "neutral" };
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
  const serverX = self?.x ?? TABLE_TENNIS_WIDTH / 2;
  const [aim, setAim] = useState(serverX);
  const [dragging, setDragging] = useState(false);
  const target = useRef(aim);
  const lastSent = useRef<number | null>(null);
  const lastSentAt = useRef(0);
  const control = useRef<HTMLInputElement>(null);

  const flushAim = useCallback(() => {
    if (!active) return;
    const x = target.current;
    if (lastSent.current === x) return;
    if (onAim(match.matchId, x)) {
      lastSent.current = x;
      lastSentAt.current = Date.now();
    }
  }, [active, match.matchId, onAim]);

  useEffect(() => {
    if (!active) {
      setDragging(false);
      return;
    }
    control.current?.focus({ preventScroll: true });
    lastSent.current = null;
    lastSentAt.current = 0;
    const timer = setInterval(flushAim, AIM_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [active, flushAim]);

  const moveTo = (x: number) => {
    const next = clampX(x);
    target.current = next;
    setAim(next);
    if (active && Date.now() - lastSentAt.current >= AIM_INTERVAL_MS) flushAim();
  };

  const moveToPointer = (event: PointerEvent<HTMLInputElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    if (width > 0) moveTo(Math.round(((event.clientX - left) / width) * TABLE_TENNIS_WIDTH));
  };

  const ballY = seat === "north" ? TABLE_TENNIS_LENGTH - match.ball.y : match.ball.y;
  const status = matchStatus(match, seat, connected);
  const selfServing = active && match.serving === seat;
  const opponentServing = active && match.serving !== seat;
  const selfScore = self?.score ?? 0;
  const opponentScore = opponent?.score ?? 0;

  return (
    <Dialog
      title="Bóng bàn"
      open
      closeLabel="Rời bàn"
      closeButtonSize="lg"
      onOpenChange={(open) => {
        if (!open) onLeave();
      }}
      actions={
        match.phase === "result" ? (
          <Button
            size="lg"
            variant="primary"
            className={styles.rematch}
            onClick={() => onRematch(match.matchId)}
            disabled={!connected || self?.ready}
          >
            {self?.ready ? "Chờ đối thủ" : "Chơi lại"}
          </Button>
        ) : undefined
      }
    >
      <div className={styles.game} data-result={match.phase === "result" || undefined}>
        <div className={styles.scoreboard} aria-live="polite">
          <div className={styles.player} data-side="self" data-serving={selfServing || undefined}>
            <div className={styles.playerHead}>
              <span className={styles.serveDot} aria-hidden="true" />
              <span className={styles.name}>Bạn</span>
            </div>
            <div className={styles.pips} aria-hidden="true">
              {WIN_SLOTS.map((slot) => (
                <span key={slot} className={styles.pip} data-filled={selfScore >= slot || undefined} />
              ))}
            </div>
          </div>

          <div className={styles.scores}>
            <strong className={styles.points} data-side="self">
              {selfScore}
            </strong>
            <span className={styles.divider} aria-hidden="true" />
            <strong className={styles.points} data-side="opponent">
              {opponentScore}
            </strong>
          </div>

          <div className={styles.player} data-side="opponent" data-serving={opponentServing || undefined}>
            <div className={styles.playerHead}>
              <span className={styles.name}>{opponent?.name ?? "Đối thủ"}</span>
              <span className={styles.serveDot} aria-hidden="true" />
            </div>
            <div className={styles.pips} aria-hidden="true">
              {WIN_SLOTS.map((slot) => (
                <span key={slot} className={styles.pip} data-filled={opponentScore >= slot || undefined} />
              ))}
            </div>
          </div>
        </div>

        <div className={styles.tray}>
          <div
            className={styles.playArea}
            data-active={active || undefined}
            data-dragging={dragging || undefined}
          >
            <div className={styles.court}>
              <div className={styles.markings} aria-hidden="true">
                <div className={styles.net} />
              </div>
              {opponent ? (
                <div
                  className={styles.paddle}
                  data-side="opponent"
                  aria-hidden="true"
                  style={{ left: percentX(opponent.x), width: `${PADDLE_PERCENT}%` }}
                />
              ) : null}
              <div
                className={styles.paddle}
                data-side="self"
                aria-hidden="true"
                style={{ left: percentX(serverX), width: `${PADDLE_PERCENT}%` }}
              />
              {active ? (
                <div
                  className={styles.ball}
                  aria-hidden="true"
                  style={{ left: percentX(match.ball.x), top: `${(ballY / TABLE_TENNIS_LENGTH) * 100}%` }}
                />
              ) : null}
              <div className={styles.status} role="status">
                {status.text ? (
                  <span className={styles.statusPill} data-tone={status.tone}>
                    {status.text}
                  </span>
                ) : null}
              </div>
            </div>

            <div className={styles.rail} aria-hidden="true">
              <div className={styles.railTrack} />
              <div
                className={styles.railThumb}
                style={{ left: percentX(clampVisualX(active ? aim : serverX)), width: `${PADDLE_PERCENT}%` }}
              />
            </div>

            <input
              ref={control}
              className={styles.control}
              aria-label="Vị trí vợt"
              aria-keyshortcuts="ArrowLeft ArrowRight A D"
              type="range"
              min={0}
              max={TABLE_TENNIS_WIDTH}
              step={1}
              value={aim}
              disabled={!active}
              onChange={(event) => moveTo(event.currentTarget.valueAsNumber)}
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0) return;
                event.preventDefault();
                event.currentTarget.focus({ preventScroll: true });
                try {
                  event.currentTarget.setPointerCapture(event.pointerId);
                } catch {}
                setDragging(true);
                moveToPointer(event);
              }}
              onPointerMove={(event) => {
                if (event.currentTarget.hasPointerCapture(event.pointerId)) moveToPointer(event);
              }}
              onPointerUp={() => setDragging(false)}
              onPointerCancel={() => setDragging(false)}
              onKeyDown={(event) => {
                if (event.altKey || event.ctrlKey || event.metaKey) return;
                const key = event.key;
                const direction =
                  key === "ArrowLeft" || key === "a" || key === "A"
                    ? -1
                    : key === "ArrowRight" || key === "d" || key === "D"
                      ? 1
                      : 0;
                if (!direction) return;
                event.preventDefault();
                moveTo(target.current + direction * KEY_STEP);
              }}
            />
          </div>
        </div>
      </div>
    </Dialog>
  );
}

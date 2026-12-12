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
import { Zap } from "lucide-react";
import { type CSSProperties, type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import styles from "./table-tennis-dialog.module.css";

const AIM_INTERVAL_MS = 50;
const KEY_STEP = 60;
const KEY_SPIN = 0.6;
const SWIPE_RISE_PX = 24;
const SWIPE_MAX_MS = 180;
const SWIPE_SPIN_PX = 80;
const TAP_SLOP_PX = 10;
const TAP_MAX_MS = 250;
const RALLY_CHIP_MIN = 3;
const BALL_LIFT_MAX_PX = 22;
const BALL_PEAK_Z = 180;
const PADDLE_HALF = TABLE_TENNIS_PADDLE_WIDTH / 2;
const PADDLE_PERCENT = (TABLE_TENNIS_PADDLE_WIDTH / TABLE_TENNIS_WIDTH) * 100;
const WIN_SLOTS = Array.from({ length: TABLE_TENNIS_WIN_SCORE }, (_, index) => index + 1);
const percentX = (x: number) => `${(x / TABLE_TENNIS_WIDTH) * 100}%`;
const clampX = (x: number) => Math.max(0, Math.min(TABLE_TENNIS_WIDTH, x));
const clampVisualX = (x: number) => Math.max(PADDLE_HALF, Math.min(TABLE_TENNIS_WIDTH - PADDLE_HALF, x));
const clampSpin = (spin: number) => Math.max(-1, Math.min(1, spin));
const SWING_KEYS = new Set([" ", "ArrowUp", "w", "W"]);

function ballStyle(x: number, y: number, z: number): CSSProperties {
  return {
    left: percentX(x),
    top: `${(y / TABLE_TENNIS_LENGTH) * 100}%`,
    "--ball-lift": `${Math.min(BALL_LIFT_MAX_PX, (z / BALL_PEAK_Z) * BALL_LIFT_MAX_PX)}px`,
    "--ball-scale": `${1 + z / 420}`,
    "--shadow-scale": `${Math.max(0.55, 1 - z / 320)}`,
    "--shadow-opacity": `${Math.max(0.18, 0.55 - z / 380)}`,
  } as CSSProperties;
}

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
  onSwing,
  onLeave,
  onRematch,
}: {
  match: TableTennisMatch;
  userId: string;
  connected: boolean;
  onAim: (matchId: string, x: number) => boolean;
  onSwing: (matchId: string, spin: number) => boolean;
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
  const court = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const onRail = useRef(false);
  const heldDirection = useRef(0);
  const gesture = useRef<{ x: number; y: number; at: number; swung: boolean } | null>(null);
  const lastBallY = useRef(match.ball.y);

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

  const swing = (spin: number) => {
    if (active) onSwing(match.matchId, clampSpin(spin));
  };

  const trackSwipe = (event: PointerEvent<HTMLInputElement>) => {
    const start = gesture.current;
    if (!start || start.swung) return;
    const rise = event.clientY - start.y;
    if (rise <= -SWIPE_RISE_PX && event.timeStamp - start.at <= SWIPE_MAX_MS) {
      start.swung = true;
      swing((event.clientX - start.x) / SWIPE_SPIN_PX);
    }
  };

  const endGesture = (event: PointerEvent<HTMLInputElement>) => {
    const start = gesture.current;
    gesture.current = null;
    setDragging(false);
    if (!start || start.swung) return;
    const moved = Math.hypot(event.clientX - start.x, event.clientY - start.y);
    if (moved <= TAP_SLOP_PX && event.timeStamp - start.at <= TAP_MAX_MS && selfToServe) swing(0);
  };

  const moveToPointer = (event: PointerEvent<HTMLInputElement>) => {
    const area = (onRail.current ? rail.current : court.current) ?? event.currentTarget;
    const { left, width } = area.getBoundingClientRect();
    if (width > 0) moveTo(Math.round(((event.clientX - left) / width) * TABLE_TENNIS_WIDTH));
  };

  const flipY = (y: number) => (seat === "north" ? TABLE_TENNIS_LENGTH - y : y);
  const ballY = flipY(match.ball.y);
  const heading = ballY < flipY(lastBallY.current) ? "away" : "toward";
  useEffect(() => {
    lastBallY.current = match.ball.y;
  }, [match.ball.y]);
  const selfToServe = active && match.phase === "serve" && match.serving === seat;
  const spinDirection = match.ball.spin < 0 ? "left" : "right";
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
            <div className={styles.surface}>
              <div ref={court} className={styles.court}>
                <div className={styles.markings} aria-hidden="true">
                  <div className={styles.net} />
                </div>
                {match.rally >= RALLY_CHIP_MIN ? (
                  <span className={styles.rally} aria-hidden="true">
                    x{match.rally}
                  </span>
                ) : null}
                {opponent ? (
                  <div
                    key={`opponent-${opponent.swingSeq}`}
                    className={styles.paddle}
                    data-side="opponent"
                    data-swung={opponent.swingSeq > 0 || undefined}
                    aria-hidden="true"
                    style={{ left: percentX(opponent.x), width: `${PADDLE_PERCENT}%` }}
                  />
                ) : null}
                <div
                  key={`self-${self?.swingSeq ?? 0}`}
                  className={styles.paddle}
                  data-side="self"
                  data-swung={(self?.swingSeq ?? 0) > 0 || undefined}
                  aria-hidden="true"
                  style={{ left: percentX(serverX), width: `${PADDLE_PERCENT}%` }}
                />
                {active && match.lastBounce ? (
                  <span
                    key={match.lastBounce.seq}
                    className={styles.bounceRing}
                    aria-hidden="true"
                    style={{
                      left: percentX(match.lastBounce.x),
                      top: `${(flipY(match.lastBounce.y) / TABLE_TENNIS_LENGTH) * 100}%`,
                    }}
                  />
                ) : null}
                {active ? (
                  <>
                    <div
                      className={styles.ballShadow}
                      aria-hidden="true"
                      style={ballStyle(match.ball.x, ballY, match.ball.z)}
                    />
                    <div
                      className={styles.ball}
                      aria-hidden="true"
                      data-shot={match.lastShot ?? undefined}
                      data-heading={heading}
                      data-spin={match.lastShot === "spin" ? spinDirection : undefined}
                      style={ballStyle(match.ball.x, ballY, match.ball.z)}
                    />
                  </>
                ) : null}
                <div className={styles.status} role="status">
                  {status.text ? (
                    <span className={styles.statusPill} data-tone={status.tone}>
                      {status.text}
                    </span>
                  ) : null}
                </div>
              </div>

              <div className={styles.railRow}>
                <div ref={rail} className={styles.rail} aria-hidden="true">
                  <div className={styles.railTrack} />
                  <div
                    className={styles.railThumb}
                    style={{
                      left: percentX(clampVisualX(active ? aim : serverX)),
                      width: `${PADDLE_PERCENT}%`,
                    }}
                  />
                </div>
                <Button
                  variant="icon"
                  size="lg"
                  shape="pill"
                  className={styles.swing}
                  aria-label="Đập bóng"
                  disabled={!active}
                  onClick={() => swing(0)}
                >
                  <Zap aria-hidden="true" />
                </Button>
              </div>

              <input
                ref={control}
                className={styles.control}
                aria-label="Vị trí vợt"
                aria-keyshortcuts="ArrowLeft ArrowRight A D Space ArrowUp W"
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
                  gesture.current = { x: event.clientX, y: event.clientY, at: event.timeStamp, swung: false };
                  onRail.current = event.clientY >= (rail.current?.getBoundingClientRect().top ?? Infinity);
                  setDragging(true);
                  moveToPointer(event);
                }}
                onPointerMove={(event) => {
                  if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
                  moveToPointer(event);
                  trackSwipe(event);
                }}
                onPointerUp={endGesture}
                onPointerCancel={() => {
                  gesture.current = null;
                  setDragging(false);
                }}
                onKeyUp={(event) => {
                  if (directionOf(event.key) === heldDirection.current) heldDirection.current = 0;
                }}
                onBlur={() => {
                  heldDirection.current = 0;
                }}
                onKeyDown={(event) => {
                  if (event.altKey || event.ctrlKey || event.metaKey) return;
                  if (SWING_KEYS.has(event.key)) {
                    event.preventDefault();
                    if (!event.repeat) swing(heldDirection.current * KEY_SPIN);
                    return;
                  }
                  const direction = directionOf(event.key);
                  if (!direction) return;
                  event.preventDefault();
                  heldDirection.current = direction;
                  moveTo(target.current + direction * KEY_STEP);
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

function directionOf(key: string): number {
  if (key === "ArrowLeft" || key === "a" || key === "A") return -1;
  if (key === "ArrowRight" || key === "d" || key === "D") return 1;
  return 0;
}

"use client";

import {
  TABLE_TENNIS_LENGTH,
  TABLE_TENNIS_PADDLE_WIDTH,
  TABLE_TENNIS_WIDTH,
  type TableTennisMatch,
} from "@xom/protocol/realtime";
import { Icon } from "@xom/ui";
import type { LucideIcon } from "lucide-react";
import { type CSSProperties, type ReactNode, type Ref, useEffect, useRef } from "react";
import styles from "./table-tennis-dialog.module.css";

const RALLY_CHIP_MIN = 3;
const BALL_LIFT_MAX_PX = 22;
const BALL_PEAK_Z = 180;
const PADDLE_HALF = TABLE_TENNIS_PADDLE_WIDTH / 2;
export const PADDLE_PERCENT = (TABLE_TENNIS_PADDLE_WIDTH / TABLE_TENNIS_WIDTH) * 100;
export const percentX = (x: number) => (x / TABLE_TENNIS_WIDTH) * 100;
const percentY = (y: number) => (y / TABLE_TENNIS_LENGTH) * 100;
export const clampVisualX = (x: number) =>
  Math.max(PADDLE_HALF, Math.min(TABLE_TENNIS_WIDTH - PADDLE_HALF, x));

function ballStyle(x: number, y: number, z: number): CSSProperties {
  return {
    "--x": percentX(x),
    "--y": percentY(y),
    "--ball-lift": `${Math.min(BALL_LIFT_MAX_PX, (z / BALL_PEAK_Z) * BALL_LIFT_MAX_PX)}px`,
    "--ball-scale": `${1 + z / 420}`,
    "--shadow-scale": `${Math.max(0.55, 1 - z / 320)}`,
    "--shadow-opacity": `${Math.max(0.18, 0.55 - z / 380)}`,
  } as CSSProperties;
}

export type StatusTone = "neutral" | "win" | "warn";

export type CourtStatus = { text: string; tone: StatusTone; icon?: LucideIcon };

export type CourtPaddle = {
  x: number;
  swingSeq: number;
  name?: string;
};

export function TableTennisCourt({
  courtRef,
  near,
  far,
  flip,
  ball,
  lastShot,
  lastBounce,
  rally,
  status,
  target,
  action,
  children,
}: {
  courtRef?: Ref<HTMLDivElement>;
  near: CourtPaddle | null;
  far: CourtPaddle | null;
  flip: boolean;
  ball: TableTennisMatch["ball"] | null;
  lastShot: TableTennisMatch["lastShot"];
  lastBounce: TableTennisMatch["lastBounce"];
  rally: number;
  status: CourtStatus;
  target?: number | null;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const flipY = (y: number) => (flip ? TABLE_TENNIS_LENGTH - y : y);
  const ballY = ball ? flipY(ball.y) : 0;
  const lastBallY = useRef(ballY);
  const heading = ballY < lastBallY.current ? "away" : "toward";
  useEffect(() => {
    lastBallY.current = ballY;
  }, [ballY]);
  const spinDirection = (ball?.spin ?? 0) < 0 ? "left" : "right";

  return (
    <div ref={courtRef} className={styles.court}>
      <div className={styles.markings} aria-hidden="true">
        <div className={styles.net} />
      </div>
      {rally >= RALLY_CHIP_MIN ? (
        <span className={styles.rally} aria-hidden="true">
          x{rally}
        </span>
      ) : null}
      {far ? <Paddle side="opponent" paddle={far} /> : null}
      {target !== undefined && target !== null ? (
        <div
          className={styles.target}
          data-target=""
          aria-hidden="true"
          style={{ "--x": percentX(clampVisualX(target)), width: `${PADDLE_PERCENT}%` } as CSSProperties}
        />
      ) : null}
      {near ? <Paddle side="self" paddle={near} /> : null}
      {ball && lastBounce ? (
        <span
          key={lastBounce.seq}
          className={styles.bounceRing}
          aria-hidden="true"
          style={
            {
              "--x": percentX(lastBounce.x),
              "--y": percentY(flipY(lastBounce.y)),
            } as CSSProperties
          }
        />
      ) : null}
      {ball ? (
        <>
          <div className={styles.ballShadow} aria-hidden="true" style={ballStyle(ball.x, ballY, ball.z)} />
          <div
            className={styles.ball}
            aria-hidden="true"
            data-shot={lastShot ?? undefined}
            data-heading={heading}
            data-spin={lastShot === "spin" ? spinDirection : undefined}
            style={ballStyle(ball.x, ballY, ball.z)}
          />
        </>
      ) : null}
      <div className={styles.status} role="status">
        {status.text ? (
          <span className={styles.statusPill} data-tone={status.tone}>
            {status.icon ? <Icon icon={status.icon} size={16} /> : null}
            {status.text}
          </span>
        ) : null}
      </div>
      {action ? <div className={styles.statusAction}>{action}</div> : null}
      {children}
    </div>
  );
}

function Paddle({ side, paddle }: { side: "self" | "opponent"; paddle: CourtPaddle }) {
  return (
    <>
      <div
        key={`${side}-${paddle.swingSeq}`}
        className={styles.paddle}
        data-side={side}
        data-swung={paddle.swingSeq > 0 || undefined}
        aria-hidden="true"
        style={{ "--x": percentX(paddle.x), width: `${PADDLE_PERCENT}%` } as CSSProperties}
      />
      {paddle.name ? (
        <span
          className={styles.paddleName}
          data-side={side}
          style={{ "--x": percentX(clampVisualX(paddle.x)) } as CSSProperties}
        >
          {paddle.name}
        </span>
      ) : null}
    </>
  );
}

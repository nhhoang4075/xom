"use client";

import { TABLE_TENNIS_LENGTH, TABLE_TENNIS_PADDLE_WIDTH, TABLE_TENNIS_WIDTH } from "@xom/protocol/realtime";
import { Icon } from "@xom/ui";
import type { LucideIcon } from "lucide-react";
import {
  type CSSProperties,
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useReducedMotion } from "#src/hooks/use-reduced-motion.ts";
import type { TableTennisMotion, TableTennisSample } from "#src/lib/world/table-tennis-track.ts";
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

const orient = (y: number, flip: boolean) => (flip ? TABLE_TENNIS_LENGTH - y : y);

function drawPositions(court: HTMLElement, sample: TableTennisSample, flip: boolean): void {
  const { x, y, z } = sample.ball;
  const near = flip ? sample.north : sample.south;
  const far = flip ? sample.south : sample.north;
  const set = (name: string, value: number | string) => court.style.setProperty(name, `${value}`);
  set("--ball-x", percentX(x));
  set("--ball-y", percentY(orient(y, flip)));
  set("--ball-lift", `${Math.min(BALL_LIFT_MAX_PX, (z / BALL_PEAK_Z) * BALL_LIFT_MAX_PX)}px`);
  set("--ball-scale", 1 + z / 420);
  set("--shadow-scale", Math.max(0.55, 1 - z / 320));
  set("--shadow-opacity", Math.max(0.18, 0.55 - z / 380));
  if (near !== null) set("--near-x", percentX(near));
  if (far !== null) set("--far-x", percentX(far));
}

type BallMarks = Pick<TableTennisSample, "visible" | "lastShot" | "lastBounce"> & {
  heading: "away" | "toward";
  spin: "left" | "right";
};

const HIDDEN_BALL: BallMarks = {
  visible: false,
  lastShot: null,
  lastBounce: null,
  heading: "toward",
  spin: "right",
};

function ballMarks(sample: TableTennisSample | null, flip: boolean): BallMarks {
  if (!sample) return HIDDEN_BALL;
  return {
    visible: sample.visible,
    lastShot: sample.lastShot,
    lastBounce: sample.lastBounce,
    heading: sample.heading === (flip ? "south" : "north") ? "away" : "toward",
    spin: sample.spin < 0 ? "left" : "right",
  };
}

const sameMarks = (a: BallMarks, b: BallMarks) =>
  a.visible === b.visible &&
  a.lastShot === b.lastShot &&
  a.lastBounce?.seq === b.lastBounce?.seq &&
  a.heading === b.heading &&
  a.spin === b.spin;

export type StatusTone = "neutral" | "win" | "warn";

export type CourtStatus = { text: string; tone: StatusTone; icon?: LucideIcon };

export type CourtPaddle = {
  swingSeq: number;
  name?: string;
};

export function TableTennisCourt({
  courtRef,
  near,
  far,
  flip,
  motion,
  live,
  rally,
  status,
  target,
  children,
}: {
  courtRef?: Ref<HTMLDivElement>;
  near: CourtPaddle | null;
  far: CourtPaddle | null;
  flip: boolean;
  motion: TableTennisMotion;
  live: boolean;
  rally: number;
  status: CourtStatus;
  target?: number | null;
  children?: ReactNode;
}) {
  const court = useRef<HTMLDivElement>(null);
  useImperativeHandle(courtRef, () => court.current as HTMLDivElement, []);
  const still = useReducedMotion();
  const [marks, setMarks] = useState(() => ballMarks(motion.sample(performance.now()), flip));
  useLayoutEffect(() => {
    let frame = 0;
    const draw = (now: number) => {
      frame = 0;
      const sample = motion.sample(still ? Number.POSITIVE_INFINITY : now);
      if (sample && court.current) drawPositions(court.current, sample, flip);
      const next = ballMarks(sample, flip);
      setMarks((current) => (sameMarks(current, next) ? current : next));
      if (sample && !sample.settled) frame = requestAnimationFrame(draw);
    };
    const wake = () => {
      if (!frame) frame = requestAnimationFrame(draw);
    };
    draw(performance.now());
    const unsubscribe = motion.subscribe(wake);
    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
    };
  }, [motion, flip, still]);
  const { lastBounce, lastShot } = marks;
  const ballShown = live && marks.visible;

  return (
    <div ref={court} className={styles.court}>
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
      {ballShown && lastBounce ? (
        <span
          key={lastBounce.seq}
          className={styles.bounceRing}
          aria-hidden="true"
          style={
            {
              "--x": percentX(lastBounce.x),
              "--y": percentY(orient(lastBounce.y, flip)),
            } as CSSProperties
          }
        />
      ) : null}
      {ballShown ? (
        <>
          <div className={styles.ballShadow} aria-hidden="true" />
          <div
            className={styles.ball}
            aria-hidden="true"
            data-shot={lastShot ?? undefined}
            data-heading={marks.heading}
            data-spin={lastShot === "spin" ? marks.spin : undefined}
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
        style={{ width: `${PADDLE_PERCENT}%` }}
      />
      {paddle.name ? (
        <span className={styles.paddleName} data-side={side}>
          {paddle.name}
        </span>
      ) : null}
    </>
  );
}

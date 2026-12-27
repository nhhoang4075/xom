"use client";

import {
  TABLE_TENNIS_PRACTICE_BALLS,
  TableTennisPractice,
  type TableTennisPracticeView,
  TICK_MS,
} from "@xom/core/sim";
import { Button, Dialog, Icon, Kbd } from "@xom/ui";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  Gamepad2,
  Hand,
  type LucideIcon,
  Mouse,
  MoveHorizontal,
  RotateCcw,
  TableTennis,
  Target,
  TennisBall,
  Timer,
  Tornado,
  Zap,
} from "lucide-react";
import { Fragment, type ReactNode, useCallback, useEffect, useState } from "react";
import { useMediaQuery } from "#src/hooks/use-media-query.ts";
import { useTableTennisControls } from "#src/hooks/use-table-tennis-controls.ts";
import { ShootingStar } from "#src/lib/icons/shooting-star.ts";
import { type TableTennisFrame, TableTennisMotion } from "#src/lib/world/table-tennis-track.ts";
import type { StatusTone } from "./table-tennis-court.tsx";
import styles from "./table-tennis-dialog.module.css";
import { TableTennisPad } from "./table-tennis-pad.tsx";

const TOUCH_QUERY = "(pointer: coarse)";

const arrow = (glyph: LucideIcon, label: string) => (
  <Kbd aria-label={label}>
    <Icon icon={glyph} size={16} />
  </Kbd>
);

const LEFT = arrow(ArrowLeft, "Mũi tên trái");
const RIGHT = arrow(ArrowRight, "Mũi tên phải");
const UP = arrow(ArrowUp, "Mũi tên lên");

type GuideOption = { id: string; nodes: ReactNode };
type GuideStep = { icon: LucideIcon; title: string; options: GuideOption[]; note?: string };

const glyph = (icon: LucideIcon, label: string) => <Icon icon={icon} size={20} label={label} />;

const hint = (icon: LucideIcon, text: string) => (
  <>
    <Icon icon={icon} size={20} />
    <span>{text}</span>
  </>
);

const POINTER_STEPS: readonly GuideStep[] = [
  {
    icon: MoveHorizontal,
    title: "Di chuyển vợt",
    options: [
      {
        id: "arrows",
        nodes: (
          <>
            {LEFT}
            {RIGHT}
          </>
        ),
      },
      {
        id: "ad",
        nodes: (
          <>
            <Kbd>A</Kbd>
            <Kbd>D</Kbd>
          </>
        ),
      },
      { id: "mouse", nodes: <>{glyph(Mouse, "Kéo chuột trên bàn")}</> },
    ],
  },
  {
    icon: TableTennis,
    title: "Đánh bóng",
    options: [
      {
        id: "space",
        nodes: (
          <>
            <Kbd>Space</Kbd>
          </>
        ),
      },
      { id: "up", nodes: <>{UP}</> },
      {
        id: "w",
        nodes: (
          <>
            <Kbd>W</Kbd>
          </>
        ),
      },
    ],
  },
  {
    icon: Tornado,
    title: "Đánh xoáy",
    options: [
      {
        id: "left",
        nodes: (
          <>
            {LEFT}
            <Kbd>+</Kbd>
            <Kbd>Space</Kbd>
          </>
        ),
      },
      {
        id: "right",
        nodes: (
          <>
            {RIGHT}
            <Kbd>+</Kbd>
            <Kbd>Space</Kbd>
          </>
        ),
      },
    ],
  },
  {
    icon: TennisBall,
    title: "Giao bóng",
    options: [
      {
        id: "space",
        nodes: (
          <>
            <Kbd>Space</Kbd>
          </>
        ),
      },
    ],
    note: "5s",
  },
  {
    icon: ShootingStar,
    title: "Đập mạnh",
    options: [{ id: "target", nodes: hint(Target, "Đánh đúng lúc bóng tới giữa vợt") }],
  },
];

const TOUCH_STEPS: readonly GuideStep[] = [
  {
    icon: MoveHorizontal,
    title: "Di chuyển vợt",
    options: [{ id: "drag", nodes: <>{glyph(Hand, "Kéo trên bàn hoặc thanh trượt")}</> }],
  },
  {
    icon: TableTennis,
    title: "Đánh bóng",
    options: [
      { id: "swipe", nodes: <>{glyph(ArrowUp, "Vuốt nhanh lên")}</> },
      { id: "button", nodes: <>{glyph(Zap, "Nút đập bóng")}</> },
    ],
  },
  {
    icon: Tornado,
    title: "Đánh xoáy",
    options: [
      { id: "left", nodes: <>{glyph(ArrowUpLeft, "Vuốt chéo trái")}</> },
      { id: "right", nodes: <>{glyph(ArrowUpRight, "Vuốt chéo phải")}</> },
    ],
  },
  {
    icon: TennisBall,
    title: "Giao bóng",
    options: [{ id: "tap", nodes: <>{glyph(Hand, "Chạm bàn")}</> }],
    note: "5s",
  },
  {
    icon: ShootingStar,
    title: "Đập mạnh",
    options: [{ id: "target", nodes: hint(Target, "Đánh đúng lúc bóng tới giữa vợt") }],
  },
];

function practiceStatus(view: TableTennisPracticeView): { text: string; tone: StatusTone } {
  if (view.phase === "done") {
    const returned = view.outcomes.filter((outcome) => outcome.returned).length;
    return {
      text: `Đỡ được ${returned}/${TABLE_TENNIS_PRACTICE_BALLS} bóng`,
      tone: returned === TABLE_TENNIS_PRACTICE_BALLS ? "win" : "neutral",
    };
  }
  if (view.phase === "feed")
    return { text: `Bóng ${view.ballIndex + 1}/${TABLE_TENNIS_PRACTICE_BALLS}`, tone: "neutral" };
  return { text: "", tone: "neutral" };
}

export function TableTennisGuide({ onClose, onPlay }: { onClose: () => void; onPlay?: () => void }) {
  const touch = useMediaQuery(TOUCH_QUERY);
  const [practicing, setPracticing] = useState(false);
  const [round, setRound] = useState(0);
  const steps = touch ? TOUCH_STEPS : POINTER_STEPS;

  const start = () => {
    setRound((current) => current + 1);
    setPracticing(true);
  };

  const finish = onPlay ? (
    <Button size="lg" variant="primary" className={styles.guideAction} onClick={onPlay}>
      <Icon icon={Gamepad2} size={20} />
      Vào chơi
    </Button>
  ) : null;

  return (
    <Dialog
      title="Cách chơi bóng bàn"
      scrim="plain"
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={
        <div className={styles.guideActions}>
          <Button size="lg" className={styles.guideAction} onClick={start}>
            <Icon icon={practicing ? RotateCcw : Target} size={20} />
            {practicing ? "Tập lại" : "Luyện tập"}
          </Button>
          {finish}
        </div>
      }
    >
      <div className={styles.game}>
        {practicing ? (
          <PracticeCourt key={round} />
        ) : (
          <ul className={styles.guideSteps}>
            {steps.map((step) => (
              <GuideRow key={step.title} step={step} />
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}

function GuideRow({ step }: { step: GuideStep }) {
  return (
    <li className={styles.guideStep}>
      <span className={styles.guideIcon}>
        <Icon icon={step.icon} size={20} />
      </span>
      <span className={styles.guideTitle}>{step.title}</span>
      <span className={styles.guideKeys}>
        {step.options.map((option, index) => (
          <Fragment key={option.id}>
            {index > 0 ? <span className={styles.guideOr}>/</span> : null}
            <span className={styles.guideCombo}>{option.nodes}</span>
          </Fragment>
        ))}
        {step.note ? (
          <span className={styles.guideNote}>
            <Icon icon={Timer} size={16} />
            {step.note}
          </span>
        ) : null}
      </span>
    </li>
  );
}

const PRACTICE_PHASES = { feed: "serve", playing: "playing", done: "result" } as const;

function practiceFrame(view: TableTennisPracticeView): TableTennisFrame {
  return {
    matchId: "practice",
    phase: PRACTICE_PHASES[view.phase],
    ball: view.ball,
    lastShot: view.lastShot,
    lastBounce: view.lastBounce,
    north: { x: view.feederX, swingSeq: 0 },
    south: { x: view.paddleX, swingSeq: view.swingSeq },
  };
}

function PracticeCourt() {
  const [practice] = useState(() => new TableTennisPractice(performance.now()));
  const [motion] = useState(() => {
    const created = new TableTennisMotion();
    created.record(practiceFrame(practice.view()), performance.now());
    return created;
  });
  const [view, setView] = useState(() => practice.view());
  const active = view.phase !== "done";
  const show = useCallback(() => {
    const next = practice.view();
    motion.record(practiceFrame(next), performance.now());
    setView(next);
  }, [motion, practice]);

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      practice.tick(performance.now());
      show();
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [active, practice, show]);

  const controls = useTableTennisControls({
    active,
    initialX: view.paddleX,
    canTapServe: false,
    onMove: (x) => practice.aim(x),
    onSwing: (spin) => {
      if (practice.swing(spin, performance.now())) show();
    },
  });

  return (
    <div className={styles.tray}>
      <TableTennisPad
        controls={controls}
        active={active}
        thumbX={active ? controls.aim : view.paddleX}
        court={{
          near: { swingSeq: view.swingSeq },
          far: { swingSeq: 0 },
          flip: false,
          motion,
          live: true,
          rally: 0,
          status: practiceStatus(view),
          target: active ? controls.aim : null,
        }}
      />
    </div>
  );
}

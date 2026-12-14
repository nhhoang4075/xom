"use client";

import {
  TABLE_TENNIS_PRACTICE_BALLS,
  TableTennisPractice,
  type TableTennisPracticeView,
  TICK_MS,
} from "@xom/core/sim";
import { Button, Dialog } from "@xom/ui";
import { useEffect, useState } from "react";
import { useMediaQuery } from "#src/hooks/use-media-query.ts";
import { useTableTennisControls } from "#src/hooks/use-table-tennis-controls.ts";
import type { StatusTone } from "./table-tennis-court.tsx";
import styles from "./table-tennis-dialog.module.css";
import { TableTennisPad } from "./table-tennis-pad.tsx";

const TOUCH_QUERY = "(pointer: coarse)";

const POINTER_STEPS = [
  "Di chuyển vợt: bấm ← → hoặc A D, hoặc kéo chuột trên bàn.",
  "Đánh bóng: bấm Space, ↑ hoặc W. Giữ ← hoặc → khi đánh để bóng xoáy.",
  "Giao bóng: đến lượt bạn thì đánh để giao, sau 5 giây bóng tự giao.",
  "Đánh đúng lúc bóng tới giữa vợt để đập mạnh.",
] as const;

const TOUCH_STEPS = [
  "Di chuyển vợt: kéo trên bàn hoặc trên thanh trượt bên dưới.",
  "Đánh bóng: vuốt nhanh lên hoặc chạm nút Đập bóng. Vuốt chéo để bóng xoáy.",
  "Giao bóng: đến lượt bạn thì chạm bàn để giao, sau 5 giây bóng tự giao.",
  "Đánh đúng lúc bóng tới giữa vợt để đập mạnh.",
] as const;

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
    <Button size="lg" variant="primary" onClick={onPlay}>
      {practicing ? "Vào bàn" : "Bỏ qua, vào bàn"}
    </Button>
  ) : null;

  return (
    <Dialog
      title="Cách chơi bóng bàn"
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={
        <div className={styles.guideActions}>
          <Button size="lg" onClick={start}>
            {practicing ? "Tập lại" : `Tập ${TABLE_TENNIS_PRACTICE_BALLS} bóng`}
          </Button>
          {finish}
        </div>
      }
    >
      <div className={styles.game}>
        {practicing ? (
          <PracticeCourt key={round} />
        ) : (
          <ol className={styles.guideSteps}>
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        )}
      </div>
    </Dialog>
  );
}

function PracticeCourt() {
  const [practice] = useState(() => new TableTennisPractice(performance.now()));
  const [view, setView] = useState(() => practice.view());
  const active = view.phase !== "done";

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      practice.tick(performance.now());
      setView(practice.view());
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [active, practice]);

  const controls = useTableTennisControls({
    active,
    initialX: view.paddleX,
    canTapServe: false,
    onMove: (x) => practice.aim(x),
    onSwing: (spin) => {
      if (practice.swing(spin, performance.now())) setView(practice.view());
    },
  });

  return (
    <div className={styles.tray}>
      <TableTennisPad
        controls={controls}
        active={active}
        thumbX={active ? controls.aim : view.paddleX}
        court={{
          near: { x: view.paddleX, swingSeq: view.swingSeq },
          far: { x: view.feederX, swingSeq: 0 },
          flip: false,
          ball: active ? view.ball : null,
          lastShot: view.lastShot,
          lastBounce: view.lastBounce,
          rally: 0,
          status: practiceStatus(view),
          target: active ? controls.aim : null,
        }}
      />
    </div>
  );
}

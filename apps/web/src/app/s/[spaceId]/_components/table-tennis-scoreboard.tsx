"use client";

import { TABLE_TENNIS_WIN_SCORE } from "@xom/protocol/realtime";
import styles from "./table-tennis-dialog.module.css";

const WIN_SLOTS = Array.from({ length: TABLE_TENNIS_WIN_SCORE }, (_, index) => index + 1);

export type ScoreSide = { name: string; score: number; serving: boolean };

export function TableTennisScoreboard({ near, far }: { near: ScoreSide; far: ScoreSide }) {
  return (
    <div className={styles.scoreboard} aria-live="polite">
      <div className={styles.player} data-side="self" data-serving={near.serving || undefined}>
        <div className={styles.playerHead}>
          <span className={styles.serveDot} aria-hidden="true" />
          <span className={styles.name}>{near.name}</span>
        </div>
        <Pips score={near.score} />
      </div>

      <div className={styles.scores}>
        <strong className={styles.points} data-side="self">
          {near.score}
        </strong>
        <span className={styles.divider} aria-hidden="true" />
        <strong className={styles.points} data-side="opponent">
          {far.score}
        </strong>
      </div>

      <div className={styles.player} data-side="opponent" data-serving={far.serving || undefined}>
        <div className={styles.playerHead}>
          <span className={styles.name}>{far.name}</span>
          <span className={styles.serveDot} aria-hidden="true" />
        </div>
        <Pips score={far.score} />
      </div>
    </div>
  );
}

function Pips({ score }: { score: number }) {
  return (
    <div className={styles.pips} aria-hidden="true">
      {WIN_SLOTS.map((slot) => (
        <span key={slot} className={styles.pip} data-filled={score >= slot || undefined} />
      ))}
    </div>
  );
}

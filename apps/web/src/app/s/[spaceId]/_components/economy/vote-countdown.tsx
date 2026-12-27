"use client";

import { VOTE_DURATION_MS } from "@xom/core/rules";
import { type CSSProperties, useEffect, useState } from "react";
import { countdownText } from "#src/lib/economy/vote-display.ts";
import styles from "./vote-countdown.module.css";

export function VoteCountdown({ closesAt }: { closesAt: string }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const left = Math.max(0, Date.parse(closesAt) - now);
  const share = Math.min(1, left / VOTE_DURATION_MS);
  return (
    <span className={styles.countdown} role="timer" aria-label="Thời gian còn lại">
      <span className={styles.ring} style={{ "--share": share } as CSSProperties} aria-hidden="true" />
      {countdownText(left)}
    </span>
  );
}

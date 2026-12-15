"use client";

import { Button, Icon } from "@xom/ui";
import { Timer, X } from "lucide-react";
import { useEffect } from "react";
import { XuCoin } from "#src/components/xu-coin.tsx";
import { type FocusSummary, focusDurationText } from "#src/lib/world/focus-session-display.ts";
import styles from "./focus-summary-card.module.css";
import surface from "./hud-surface.module.css";

export const FOCUS_SUMMARY_MS = 8000;

export function FocusSummaryCard({ summary, onClose }: { summary: FocusSummary; onClose: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onClose, FOCUS_SUMMARY_MS);
    return () => clearTimeout(timer);
  }, [onClose]);

  return (
    <section
      className={`${surface.surface} ${styles.card}`}
      role="status"
      aria-label="Tóm tắt phiên tập trung"
    >
      <span className={styles.mark}>
        <Icon icon={Timer} size={24} />
      </span>
      <div className={styles.body}>
        <span className={styles.caption}>Phiên tập trung</span>
        <strong className={styles.duration}>{focusDurationText(summary.minutes)}</strong>
      </div>
      {summary.xu !== null ? (
        <span className={styles.reward}>
          <XuCoin size={16} />+{summary.xu} Xu
        </span>
      ) : null}
      <Button variant="icon" size="sm" shape="pill" aria-label="Đóng" tooltip="Đóng" onClick={onClose}>
        <Icon icon={X} size={16} />
      </Button>
    </section>
  );
}

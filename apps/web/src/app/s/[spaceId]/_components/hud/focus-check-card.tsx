"use client";

import { Button, Icon } from "@xom/ui";
import { Timer } from "lucide-react";
import { useEffect } from "react";
import { isFocusCheckKey } from "#src/lib/world/focus-state.ts";
import styles from "./focus-check-card.module.css";
import surface from "./hud-surface.module.css";

export function FocusCheckCard({ shortcuts, onAnswer }: { shortcuts: () => boolean; onAnswer: () => void }) {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (!isFocusCheckKey(e) || !shortcuts()) return;
      e.preventDefault();
      onAnswer();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [shortcuts, onAnswer]);

  return (
    <div className={`${surface.surface} ${styles.card}`} role="status">
      <span className={styles.chip}>
        <Icon icon={Timer} />
      </span>
      <span className={styles.text}>Vẫn đang tập trung chứ?</span>
      <Button size="sm" shape="pill" variant="accent" aria-keyshortcuts="Enter" onClick={onAnswer}>
        Vẫn đang
      </Button>
    </div>
  );
}

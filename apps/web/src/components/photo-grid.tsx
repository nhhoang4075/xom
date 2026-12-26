import type { ReactNode } from "react";
import styles from "./photo-grid.module.css";

export function PhotoGrid({ count, children }: { count: number; children: ReactNode }) {
  return (
    <div className={styles.grid} data-count={count}>
      {children}
    </div>
  );
}

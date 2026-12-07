import type { ReactNode } from "react";
import { OutsideBar } from "./outside-bar.tsx";
import styles from "./outside-frame.module.css";

export function OutsideFrame({ children }: { children: ReactNode }) {
  return (
    <div className={styles.frame}>
      <OutsideBar />
      {children}
    </div>
  );
}

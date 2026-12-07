import type { ReactNode } from "react";
import { OutsideFrame } from "./outside-frame.tsx";
import page from "./page.module.css";
import styles from "./system-message.module.css";

export function SystemMessage({
  code,
  title,
  children,
}: {
  code: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <OutsideFrame>
      <main className={styles.main}>
        <div className={styles.corner} aria-hidden="true">
          <i className={styles.floor} />
          <i className={styles.pool} />
          <i className={styles.wallBottom} />
          <i className={styles.wallRight} />
          <i className={styles.table} />
          <span className={styles.mascot} />
        </div>
        <p className={page.eyebrow}>{code}</p>
        <h1 className={page.title4xl}>{title}</h1>
        {children}
      </main>
    </OutsideFrame>
  );
}

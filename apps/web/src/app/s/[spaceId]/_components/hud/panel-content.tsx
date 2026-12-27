import type { ReactNode } from "react";
import styles from "./panel-content.module.css";

export function PanelContent({ children }: { children: ReactNode }) {
  return <div className={styles.content}>{children}</div>;
}

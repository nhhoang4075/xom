import type { ReactNode } from "react";
import styles from "./setting-row.module.css";

export type SettingControl = "switch" | "select" | "segmented" | "action";

export function SettingRow({
  title,
  hint,
  control,
  children,
}: {
  title: string;
  hint?: string;
  control: SettingControl;
  children?: ReactNode;
}) {
  return (
    <div className={styles.row} data-control={control}>
      <div className={styles.text}>
        <span className={styles.title}>{title}</span>
        {hint ? <p className={styles.hint}>{hint}</p> : null}
      </div>
      {children ? <div className={styles.control}>{children}</div> : null}
    </div>
  );
}

import { Skeleton } from "@xom/ui";
import styles from "./file-list-skeleton.module.css";

const ROW_KEYS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh"] as const;

export function FileListSkeleton() {
  return (
    <div className={styles.list} role="status">
      <span className="xom-visually-hidden">Đang tải…</span>
      {ROW_KEYS.map((key) => (
        <div className={styles.row} key={key}>
          <Skeleton className={styles.icon} />
          <div className={styles.lines}>
            <Skeleton className={styles.name} />
            <Skeleton className={styles.meta} />
          </div>
        </div>
      ))}
    </div>
  );
}

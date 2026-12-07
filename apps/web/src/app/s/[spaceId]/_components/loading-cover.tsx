import { Logo } from "@xom/ui";
import styles from "./loading-cover.module.css";

export function LoadingCover({ name, connecting }: { name: string | undefined; connecting: boolean }) {
  return (
    <div className={styles.cover} role="status" aria-label="Đang vào xóm">
      <div className={styles.column}>
        <Logo wordmark={false} size="lg" />
        <h1 className={styles.name}>{name ?? "Xóm"}</h1>
        <div className={styles.bar} aria-hidden="true">
          <i />
        </div>
        <p className={styles.text}>{name ? "Đang tải bản đồ…" : "Đang mở xóm…"}</p>
        {connecting ? <p className={styles.subtle}>Đang kết nối…</p> : null}
      </div>
    </div>
  );
}

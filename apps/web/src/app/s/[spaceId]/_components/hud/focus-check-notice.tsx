import { Button } from "@xom/ui";
import styles from "./focus-check-notice.module.css";

export function FocusCheckNotice({ disabled, onConfirm }: { disabled: boolean; onConfirm: () => void }) {
  return (
    <div className={styles.card}>
      <span role="status">Vẫn đang tập trung chứ?</span>
      <Button
        className={styles.confirm}
        size="sm"
        variant="accent"
        disabled={disabled}
        onClick={onConfirm}
        aria-keyshortcuts="Enter"
      >
        Vẫn đang
      </Button>
    </div>
  );
}

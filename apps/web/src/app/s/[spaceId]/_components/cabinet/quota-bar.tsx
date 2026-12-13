import type { FileQuota } from "@xom/protocol";
import { formatFileSize } from "#src/lib/files/format-file-size.ts";
import { quotaFill } from "#src/lib/files/quota-fill.ts";
import styles from "./quota-bar.module.css";

export function QuotaBar({ quota }: { quota: FileQuota }) {
  const text = `${formatFileSize(quota.usedBytes)} / ${formatFileSize(quota.maxBytes)}`;
  const fill = quotaFill(quota.usedBytes, quota.maxBytes);
  return (
    <div className={styles.quota}>
      <meter
        className={styles.meter}
        aria-label="Dung lượng"
        aria-valuetext={text}
        min={0}
        max={1}
        value={fill}
        data-full={quota.usedBytes >= quota.maxBytes || undefined}
      />
      <span className={styles.text}>{text}</span>
    </div>
  );
}

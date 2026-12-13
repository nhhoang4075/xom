import type { FileQuota } from "@xom/protocol";
import { formatFileSize } from "#src/lib/files/format-file-size.ts";
import { quotaFill } from "#src/lib/files/quota-fill.ts";
import styles from "./quota-bar.module.css";

export function QuotaBar({ quota }: { quota: FileQuota }) {
  const text = `${formatFileSize(quota.usedBytes)} / ${formatFileSize(quota.maxBytes)}`;
  const fill = quotaFill(quota.usedBytes, quota.maxBytes);
  return (
    <div className={styles.quota}>
      {/* biome-ignore lint/a11y/useSemanticElements: the native meter draws its fill offset from the track in WebKit */}
      <div
        className={styles.meter}
        role="meter"
        aria-label="Dung lượng"
        aria-valuetext={text}
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={fill}
        data-full={quota.usedBytes >= quota.maxBytes || undefined}
      >
        <i className={styles.fill} style={{ width: `${Math.round(fill * 100)}%` }} />
      </div>
      <span className={styles.text}>{text}</span>
    </div>
  );
}

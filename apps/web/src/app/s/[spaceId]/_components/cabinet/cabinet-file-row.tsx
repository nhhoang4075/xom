import type { FileDto } from "@xom/protocol";
import { Icon } from "@xom/ui";
import type { ReactNode } from "react";
import { fileTypeIcon } from "#src/lib/files/file-type-icon.ts";
import { formatFileSize } from "#src/lib/files/format-file-size.ts";
import styles from "./cabinet-file-row.module.css";

const relativeTime = new Intl.RelativeTimeFormat("vi", { numeric: "auto" });

function formatRelativeDate(createdAt: string): string {
  const seconds = Math.round((Date.parse(createdAt) - Date.now()) / 1000);
  const absolute = Math.abs(seconds);
  if (absolute < 60) return relativeTime.format(seconds, "second");
  if (absolute < 60 * 60) return relativeTime.format(Math.round(seconds / 60), "minute");
  if (absolute < 24 * 60 * 60) return relativeTime.format(Math.round(seconds / (60 * 60)), "hour");
  if (absolute < 7 * 24 * 60 * 60) return relativeTime.format(Math.round(seconds / (24 * 60 * 60)), "day");
  if (absolute < 30 * 24 * 60 * 60)
    return relativeTime.format(Math.round(seconds / (7 * 24 * 60 * 60)), "week");
  if (absolute < 365 * 24 * 60 * 60)
    return relativeTime.format(Math.round(seconds / (30 * 24 * 60 * 60)), "month");
  return relativeTime.format(Math.round(seconds / (365 * 24 * 60 * 60)), "year");
}

export function CabinetFileRow({ file, actions }: { file: FileDto; actions?: ReactNode }) {
  return (
    <li className={styles.row}>
      <span className={styles.fileIcon} aria-hidden="true">
        <Icon icon={fileTypeIcon(file.contentType)} size={20} />
      </span>
      <div className={styles.details}>
        <span className={styles.name} title={file.name}>
          {file.name}
        </span>
        <span className={styles.metadata}>
          {formatFileSize(file.sizeBytes)} · {file.uploader.displayName} ·{" "}
          <time dateTime={file.createdAt}>{formatRelativeDate(file.createdAt)}</time>
        </span>
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </li>
  );
}

import type { FileDto } from "@xom/protocol";
import { Icon, Lightbox, ListRow } from "@xom/ui";
import { type ReactNode, useState } from "react";
import { useChatImageUrl } from "#src/hooks/use-chat-image-url.ts";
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

type RowExtras = { actions?: ReactNode; trailing?: ReactNode; description?: string };

function ChatImageRow({ file, actions, trailing, description }: { file: FileDto } & RowExtras) {
  const { url, failed } = useChatImageUrl({ fileId: file.fileId });
  const [open, setOpen] = useState(false);
  return (
    <>
      <ListRow
        title={file.name}
        description={description ?? fileDescription(file)}
        leading={
          url ? (
            <img className={styles.thumb} src={url} alt="" loading="lazy" referrerPolicy="no-referrer" />
          ) : (
            <span className={styles.thumb} data-loading={!failed || undefined} aria-hidden="true">
              {failed ? <Icon icon={fileTypeIcon(file.contentType)} size={20} /> : null}
            </span>
          )
        }
        onSelect={url ? () => setOpen(true) : undefined}
        actions={actions}
        trailing={trailing}
      />
      {url ? <Lightbox src={url} alt={file.name} open={open} onOpenChange={setOpen} /> : null}
    </>
  );
}

function fileDescription(file: FileDto): string {
  return `${formatFileSize(file.sizeBytes)} · ${file.uploader.displayName} · ${formatRelativeDate(file.createdAt)}`;
}

export function CabinetFileRow({ file, actions, trailing, description }: { file: FileDto } & RowExtras) {
  if (file.source === "chat" && file.contentType.startsWith("image/")) {
    return <ChatImageRow file={file} actions={actions} trailing={trailing} description={description} />;
  }
  return (
    <ListRow
      title={file.name}
      description={description ?? fileDescription(file)}
      leading={
        <span className={styles.fileIcon} aria-hidden="true">
          <Icon icon={fileTypeIcon(file.contentType)} size={20} />
        </span>
      }
      actions={actions}
      trailing={trailing}
    />
  );
}

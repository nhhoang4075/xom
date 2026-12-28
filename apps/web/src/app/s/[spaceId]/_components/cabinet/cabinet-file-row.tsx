import type { FileDto } from "@xom/protocol";
import { Icon, Lightbox, ListRow } from "@xom/ui";
import { type ReactNode, useState } from "react";
import { useChatImageUrl } from "#src/hooks/use-chat-image-url.ts";
import { fileTypeIcon } from "#src/lib/files/file-type-icon.ts";
import { formatFileSize } from "#src/lib/files/format-file-size.ts";
import { previewKind } from "#src/lib/files/preview-kind.ts";
import { formatRelativeDate } from "#src/lib/relative-date.ts";
import styles from "./cabinet-file-row.module.css";
import { FilePreview } from "./file-preview.tsx";

type RowExtras = { actions?: ReactNode; trailing?: ReactNode; description?: string };

function ChatImageRow({ file, actions, trailing, description }: { file: FileDto } & RowExtras) {
  const { url, failed } = useChatImageUrl({ fileId: file.fileId });
  const [open, setOpen] = useState(false);
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const shown = url && url !== brokenUrl ? url : null;
  return (
    <>
      <ListRow
        title={file.name}
        description={description ?? fileDescription(file)}
        leading={
          shown ? (
            <img
              className={styles.thumb}
              src={shown}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setBrokenUrl(shown)}
            />
          ) : (
            <span className={styles.thumb} data-loading={(!url && !failed) || undefined} aria-hidden="true">
              {url || failed ? <Icon icon={fileTypeIcon(file.contentType)} size={20} /> : null}
            </span>
          )
        }
        onSelect={shown ? () => setOpen(true) : undefined}
        actions={actions}
        trailing={trailing}
      />
      {shown ? <Lightbox src={shown} alt={file.name} open={open} onOpenChange={setOpen} /> : null}
    </>
  );
}

function fileDescription(file: FileDto): string {
  const hidden = file.hiddenAt ? "Đang ẩn chờ xử lý báo cáo · " : "";
  return `${hidden}${formatFileSize(file.sizeBytes)} · ${file.uploader.displayName} · ${formatRelativeDate(file.createdAt)}`;
}

export function CabinetFileRow({
  file,
  actions,
  trailing,
  description,
  preview = false,
}: { file: FileDto; preview?: boolean } & RowExtras) {
  const [open, setOpen] = useState(false);
  const kind = preview ? previewKind(file.contentType) : null;
  if (file.source === "chat" && file.contentType.startsWith("image/")) {
    return <ChatImageRow file={file} actions={actions} trailing={trailing} description={description} />;
  }
  return (
    <>
      <ListRow
        title={file.name}
        description={description ?? fileDescription(file)}
        leading={
          <span className={styles.fileIcon} aria-hidden="true">
            <Icon icon={fileTypeIcon(file.contentType)} size={20} />
          </span>
        }
        onSelect={kind ? () => setOpen(true) : undefined}
        actions={actions}
        trailing={trailing}
      />
      {open && kind ? <FilePreview file={file} kind={kind} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

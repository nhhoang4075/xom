import type { FileDto, FilePreview as FilePreviewDto } from "@xom/protocol";
import { Dialog, Icon, Lightbox, Tooltip } from "@xom/ui";
import { ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "#src/lib/api/endpoints.ts";
import type { PreviewKind } from "#src/lib/files/preview-kind.ts";
import styles from "./file-preview.module.css";

type Loaded = { url?: string; document?: FilePreviewDto; failed?: true };

async function load(fileId: string, kind: PreviewKind): Promise<Loaded> {
  if (kind === "text") return { document: await api.filePreview(fileId) };
  return { url: (await api.fileDownloadUrl(fileId)).url };
}

export function FilePreview({
  file,
  kind,
  onClose,
}: {
  file: FileDto;
  kind: PreviewKind;
  onClose: () => void;
}) {
  const [loaded, setLoaded] = useState<Loaded>({});

  useEffect(() => {
    let current = true;
    load(file.fileId, kind)
      .then((result) => current && setLoaded(result))
      .catch(() => current && setLoaded({ failed: true }));
    return () => {
      current = false;
    };
  }, [file.fileId, kind]);

  const onOpenChange = (open: boolean) => {
    if (!open) onClose();
  };

  if (kind === "image" && loaded.url)
    return <Lightbox src={loaded.url} alt={file.name} open onOpenChange={onOpenChange} />;

  return (
    <Dialog
      title={file.name}
      size="full"
      headerAction={
        loaded.url ? (
          <Tooltip content="Mở trong tab mới">
            <a
              className="xom-btn"
              data-variant="icon"
              data-size="sm"
              href={loaded.url}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Mở trong tab mới"
            >
              <span className="xom-btn-content">
                <Icon icon={ExternalLink} size={16} />
              </span>
            </a>
          </Tooltip>
        ) : null
      }
      open
      onOpenChange={onOpenChange}
    >
      {loaded.failed ? <p role="alert">Không xem trước được tài liệu này.</p> : null}
      {!loaded.failed && !loaded.url && !loaded.document ? <p role="status">Đang tải…</p> : null}
      {loaded.url ? (
        <iframe className={styles.frame} src={loaded.url} title={file.name} referrerPolicy="no-referrer" />
      ) : null}
      {loaded.document ? (
        <>
          <pre className={styles.text}>{loaded.document.text || "Tài liệu không có chữ."}</pre>
          {loaded.document.truncated ? <p>Chỉ hiện phần đầu của tài liệu.</p> : null}
        </>
      ) : null}
    </Dialog>
  );
}

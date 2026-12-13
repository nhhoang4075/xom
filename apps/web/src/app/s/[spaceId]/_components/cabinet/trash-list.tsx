"use client";

import type { FileDto, Space } from "@xom/protocol";
import { Button, EmptyState, Icon, List, ListRow } from "@xom/ui";
import { RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useFileActions } from "#src/hooks/use-file-actions.ts";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { canSeeFileTrash } from "#src/lib/files/can-delete-file.ts";
import { fileTypeIcon } from "#src/lib/files/file-type-icon.ts";
import { formatFileSize } from "#src/lib/files/format-file-size.ts";
import { FileListSkeleton } from "./file-list-skeleton.tsx";
import styles from "./trash-list.module.css";

function loadErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 403) return "Bạn không có quyền";
  return "Không tải được thùng rác";
}

export function TrashList({
  spaceId,
  role,
  visible,
  onRestored,
}: {
  spaceId: string;
  role: Space["myRole"];
  visible: boolean;
  onRestored: () => void;
}) {
  const allowed = canSeeFileTrash(role);
  const [files, setFiles] = useState<FileDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!allowed) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.listSpaceFiles(spaceId, { deleted: true });
      setFiles(result.items);
      setCursor(result.nextCursor);
    } catch (reason) {
      setError(loadErrorMessage(reason));
    } finally {
      setLoaded(true);
      setLoading(false);
    }
  }, [allowed, spaceId]);

  useEffect(() => {
    if (visible) void refresh();
  }, [refresh, visible]);

  const actions = useFileActions({
    onChanged: async () => {
      onRestored();
      await refresh();
    },
  });

  const loadMore = useCallback(async () => {
    if (!cursor || loading || !allowed) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.listSpaceFiles(spaceId, { deleted: true, cursor });
      setFiles((current) => [...current, ...result.items]);
      setCursor(result.nextCursor);
    } catch (reason) {
      setError(loadErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }, [allowed, cursor, loading, spaceId]);

  if (!allowed) {
    return (
      <p className={styles.error} role="alert">
        Bạn không có quyền
      </p>
    );
  }

  return (
    <section className={styles.trash} aria-label="Thùng rác">
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {!loaded && !error ? <FileListSkeleton /> : null}
      {loaded && files.length === 0 && !error ? (
        <EmptyState
          className={styles.empty}
          illustration={<Icon icon={Trash2} size={24} />}
          message="Thùng rác trống"
        />
      ) : null}
      {files.length > 0 ? (
        <List className={styles.list}>
          {files.map((file) => {
            const pending = actions.isPending(file.fileId);
            return (
              <ListRow
                key={file.fileId}
                title={file.name}
                description={`${formatFileSize(file.sizeBytes)} · ${file.uploader.displayName}`}
                leading={
                  <span className={styles.fileIcon} aria-hidden="true">
                    <Icon icon={fileTypeIcon(file.contentType)} size={20} />
                  </span>
                }
                trailing={
                  <Button
                    type="button"
                    variant="icon"
                    size="sm"
                    shape="pill"
                    aria-label={`Khôi phục ${file.name}`}
                    tooltip="Khôi phục"
                    disabled={pending}
                    aria-busy={pending}
                    onClick={() => void actions.restore(file)}
                  >
                    <Icon icon={RotateCcw} />
                  </Button>
                }
              />
            );
          })}
        </List>
      ) : null}
      {cursor ? (
        <Button type="button" variant="ghost" size="sm" loading={loading} onClick={() => void loadMore()}>
          Xem thêm
        </Button>
      ) : null}
    </section>
  );
}

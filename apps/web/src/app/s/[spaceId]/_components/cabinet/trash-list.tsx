"use client";

import type { FileDto, Space } from "@xom/protocol";
import { Button, ConfirmDialog, EmptyState, Icon, List } from "@xom/ui";
import { RotateCcw, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useFileActions } from "#src/hooks/use-file-actions.ts";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { canSeeFileTrash } from "#src/lib/files/can-delete-file.ts";
import { formatFileSize } from "#src/lib/files/format-file-size.ts";
import { useToast } from "#src/providers/toast.tsx";
import { CabinetFileRow } from "./cabinet-file-row.tsx";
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
  const [purgeTarget, setPurgeTarget] = useState<FileDto | null>(null);
  const [purging, setPurging] = useState(false);
  const { toast } = useToast();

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

  const confirmPurge = useCallback(async () => {
    if (!purgeTarget || purging) return;
    setPurging(true);
    try {
      await api.purgeFile(purgeTarget.fileId);
      setPurgeTarget(null);
      onRestored();
      await refresh();
    } catch (reason) {
      toast.error(
        reason instanceof ApiError && reason.status === 403
          ? "Bạn không có quyền"
          : "Không thể xoá vĩnh viễn",
      );
    } finally {
      setPurging(false);
    }
  }, [onRestored, purgeTarget, purging, refresh, toast]);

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
      <p className={styles.note}>
        Tài liệu trong thùng rác vẫn tính vào dung lượng cho tới khi được dọn sau 30 ngày. Xoá vĩnh viễn để
        giải phóng ngay.
      </p>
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
              <CabinetFileRow
                key={file.fileId}
                file={file}
                description={`${formatFileSize(file.sizeBytes)} · ${file.uploader.displayName}`}
                trailing={
                  <span className={styles.rowActions}>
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
                    <Button
                      type="button"
                      variant="icon"
                      size="sm"
                      shape="pill"
                      aria-label={`Xoá vĩnh viễn ${file.name}`}
                      tooltip="Xoá vĩnh viễn"
                      disabled={pending}
                      onClick={() => setPurgeTarget(file)}
                    >
                      <Icon icon={X} />
                    </Button>
                  </span>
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
      <ConfirmDialog
        open={purgeTarget !== null}
        onOpenChange={(open) => {
          if (!open && !purging) setPurgeTarget(null);
        }}
        title="Xoá vĩnh viễn?"
        description={`“${purgeTarget?.name ?? ""}” sẽ bị xoá hẳn và không thể khôi phục.`}
        confirmLabel="Xoá vĩnh viễn"
        cancelLabel="Huỷ"
        tone="danger"
        loading={purging}
        onConfirm={() => void confirmPurge()}
      />
    </section>
  );
}

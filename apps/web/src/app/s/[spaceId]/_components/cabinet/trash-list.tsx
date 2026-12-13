"use client";

import type { FileDto, Space } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { FileText, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useFileActions } from "#src/hooks/use-file-actions.ts";
import { ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { canSeeFileTrash } from "#src/lib/files/can-delete-file.ts";
import { formatFileSize } from "#src/lib/files/format-file-size.ts";
import styles from "./trash-list.module.css";

function loadErrorMessage(error: unknown): string {
  if (error instanceof ApiError && error.status === 403) return "Bạn không có quyền";
  return "Không tải được thùng rác";
}

export function TrashList({ spaceId }: { spaceId: string }) {
  const [spaceAccess, setSpaceAccess] = useState<{ spaceId: string; role: Space["myRole"] } | undefined>(
    undefined,
  );
  const role = spaceAccess?.spaceId === spaceId ? spaceAccess.role : undefined;
  const [files, setFiles] = useState<FileDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setError(null);
    setFiles([]);
    setCursor(null);
    api.space(spaceId).then(
      (space) => {
        if (active) setSpaceAccess({ spaceId, role: space.myRole });
      },
      (reason: unknown) => {
        if (active) setError(loadErrorMessage(reason));
      },
    );
    return () => {
      active = false;
    };
  }, [spaceId]);

  const refresh = useCallback(async () => {
    if (!canSeeFileTrash(role ?? null)) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api.listSpaceFiles(spaceId, { deleted: true });
      setFiles(result.items);
      setCursor(result.nextCursor);
    } catch (reason) {
      setError(loadErrorMessage(reason));
    } finally {
      setLoading(false);
    }
  }, [role, spaceId]);

  useEffect(() => {
    if (role === undefined || !canSeeFileTrash(role)) return;
    void refresh();
  }, [refresh, role]);

  const actions = useFileActions({ onChanged: refresh });

  const loadMore = useCallback(async () => {
    if (!cursor || loading || !canSeeFileTrash(role ?? null)) return;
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
  }, [cursor, loading, role, spaceId]);

  if (role === undefined && !error) {
    return (
      <p className={styles.status} role="status">
        Đang tải…
      </p>
    );
  }

  if (role !== undefined && !canSeeFileTrash(role)) {
    return (
      <p className={styles.error} role="alert">
        Bạn không có quyền
      </p>
    );
  }

  return (
    <section className={styles.trash} aria-label="Thùng rác">
      <p className={styles.retention}>Giữ trong thùng rác 30 ngày</p>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {loading && files.length === 0 && !error ? (
        <p className={styles.status} role="status">
          Đang tải…
        </p>
      ) : null}
      {!loading && files.length === 0 && !error ? (
        <div className={styles.empty}>
          <Icon icon={FileText} size={24} />
          <p>Thùng rác trống</p>
        </div>
      ) : null}
      {files.length > 0 ? (
        <ul className={styles.list}>
          {files.map((file) => {
            const pending = actions.isPending(file.fileId);
            return (
              <li className={styles.row} key={file.fileId}>
                <div className={styles.details}>
                  <span className={styles.name} title={file.name}>
                    {file.name}
                  </span>
                  <span className={styles.meta}>
                    {formatFileSize(file.sizeBytes)} · {file.uploader.displayName}
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={pending}
                  aria-busy={pending}
                  onClick={() => void actions.restore(file)}
                >
                  {pending ? (
                    "Đang lưu…"
                  ) : (
                    <>
                      <Icon icon={RotateCcw} size={16} />
                      Khôi phục
                    </>
                  )}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {cursor ? (
        <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={() => void loadMore()}>
          {loading ? "Đang tải…" : "Xem thêm"}
        </Button>
      ) : null}
    </section>
  );
}

"use client";

import type { FileDto } from "@xom/protocol";
import { Button, EmptyState, Field, Icon, Select } from "@xom/ui";
import { Archive } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useCabinetFiles } from "#src/hooks/use-cabinet-files.ts";
import { formatFileSize } from "#src/lib/files/format-file-size.ts";
import { CabinetFileRow } from "./cabinet-file-row.tsx";
import styles from "./cabinet-panel.module.css";

const ALL_FILES = "all";
const UNFILED = "unfiled";
const FOLDER_PREFIX = "folder:";

export function CabinetPanel({
  spaceId,
  canUpload,
  visible,
  refreshKey,
  toolbar,
  queue,
  rowActions,
  view,
  tabs,
}: {
  spaceId: string;
  canUpload: boolean;
  visible: boolean;
  refreshKey: number;
  toolbar?: ReactNode;
  queue?: ReactNode;
  rowActions?: (file: FileDto) => ReactNode;
  view?: ReactNode;
  tabs?: ReactNode;
}) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState<string | undefined>();
  const [folderFilter, setFolderFilter] = useState(ALL_FILES);
  const seenRefreshKey = useRef(refreshKey);
  const { files, loading, error, hasMore, loadMore, refresh, quota, quotaLoading, quotaError } =
    useCabinetFiles(spaceId, { q: query, visible });

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const trimmed = search.trim();
      setQuery(trimmed ? trimmed : undefined);
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [search]);

  useEffect(() => {
    if (seenRefreshKey.current === refreshKey) return;
    seenRefreshKey.current = refreshKey;
    if (visible) void refresh();
  }, [refreshKey, refresh, visible]);

  const folders = useMemo(() => {
    const values = new Set(
      files.map((file) => file.folder).filter((folder): folder is string => folder !== null),
    );
    return [...values].sort((left, right) => {
      if (left === "Từ chat") return right === "Từ chat" ? 0 : -1;
      if (right === "Từ chat") return 1;
      return left.localeCompare(right, "vi");
    });
  }, [files]);
  const hasUnfiledFiles = files.some((file) => file.folder === null);
  const folderOptions = [
    { value: ALL_FILES, label: "Tất cả" },
    ...(hasUnfiledFiles ? [{ value: UNFILED, label: "Chưa phân loại" }] : []),
    ...folders.map((folder) => ({ value: `${FOLDER_PREFIX}${folder}`, label: folder })),
  ];
  const visibleFiles = files.filter((file) => {
    if (folderFilter === ALL_FILES) return true;
    if (folderFilter === UNFILED) return file.folder === null;
    return file.folder === folderFilter.slice(FOLDER_PREFIX.length);
  });

  useEffect(() => {
    if (folderFilter === UNFILED && !hasUnfiledFiles) setFolderFilter(ALL_FILES);
    if (folderFilter.startsWith(FOLDER_PREFIX) && !folders.includes(folderFilter.slice(FOLDER_PREFIX.length)))
      setFolderFilter(ALL_FILES);
  }, [folderFilter, folders, hasUnfiledFiles]);

  return (
    <section className={styles.panel} aria-label="Tủ tài liệu">
      <div className={styles.controls}>
        {tabs ? <div className={styles.tabs}>{tabs}</div> : null}
        {view === undefined ? (
          <>
            <Field
              className={styles.search}
              label="Tìm theo tên"
              hideLabel
              type="search"
              placeholder="Tìm theo tên"
              maxLength={100}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <div className={styles.folderToolbar}>
              <Select
                className={styles.folderSelect}
                label="Thư mục"
                hideLabel
                value={folderFilter}
                options={folderOptions}
                onValueChange={setFolderFilter}
              />
              {canUpload && toolbar ? <div className={styles.toolbar}>{toolbar}</div> : null}
            </div>
            {canUpload && queue ? <div className={styles.queue}>{queue}</div> : null}
          </>
        ) : null}
      </div>
      {view !== undefined ? (
        <div className={styles.scroll}>{view}</div>
      ) : (
        <>
          {error ? (
            <div className={styles.error} role="alert">
              <p>{error}</p>
              <Button size="sm" onClick={() => void refresh()}>
                Thử lại
              </Button>
            </div>
          ) : null}
          <div className={styles.scroll}>
            {loading && files.length === 0 && !error ? (
              <p className={styles.status} role="status">
                Đang tải tài liệu…
              </p>
            ) : visibleFiles.length === 0 && !error ? (
              <EmptyState
                className={styles.empty}
                illustration={<Icon icon={Archive} size={24} />}
                message={
                  files.length === 0 && !query
                    ? "Tủ tài liệu còn trống"
                    : query
                      ? "Không tìm thấy tài liệu phù hợp."
                      : "Không có tài liệu trong thư mục này."
                }
              />
            ) : (
              <ul className={styles.list}>
                {visibleFiles.map((file) => (
                  <CabinetFileRow key={file.fileId} file={file} actions={rowActions?.(file)} />
                ))}
              </ul>
            )}
            {hasMore && !error ? (
              <div className={styles.loadMore}>
                <Button variant="secondary" disabled={loading} onClick={() => void loadMore()}>
                  {loading ? "Đang tải…" : "Tải thêm"}
                </Button>
              </div>
            ) : null}
          </div>
        </>
      )}
      <div className={styles.quota} aria-live="polite">
        {quota ? (
          <span>
            {formatFileSize(quota.usedBytes)} / {formatFileSize(quota.maxBytes)}
          </span>
        ) : quotaLoading ? (
          <span>Đang tải dung lượng…</span>
        ) : (
          <span>{quotaError ?? "Không tải được dung lượng."}</span>
        )}
      </div>
    </section>
  );
}

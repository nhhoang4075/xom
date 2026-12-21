"use client";

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import type { RecordingDto } from "@xom/protocol";
import { Button, ConfirmDialog, EmptyState, Icon } from "@xom/ui";
import { Download, Film, Lock, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { API_URL, ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { formatFileSize } from "#src/lib/files/format-file-size.ts";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./recordings.module.css";

function duration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

function denied(error: unknown) {
  return error instanceof ApiError && (error.status === 401 || error.status === 403);
}

function NoAccess() {
  return (
    <EmptyState
      illustration={<Icon icon={Lock} />}
      message="Chỉ thành viên của xóm mới xem và tải được bản ghi."
    />
  );
}

export function RecordingsPanel({
  spaceId,
  userId,
  myRole,
}: {
  spaceId: string;
  userId: string;
  myRole: string;
}) {
  if (!userId || !["owner", "admin", "member"].includes(myRole)) return <NoAccess />;
  return (
    <MemberRecordings
      key={`${spaceId}:${userId}`}
      spaceId={spaceId}
      userId={userId}
      canDelete={myRole === "owner" || myRole === "admin"}
    />
  );
}

function MemberRecordings({
  spaceId,
  userId,
  canDelete,
}: {
  spaceId: string;
  userId: string;
  canDelete: boolean;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const settings = useQuery({ queryKey: ["me", "settings"], queryFn: api.settings, enabled: false });
  const timeZone = settings.data?.timeZone ?? "Asia/Ho_Chi_Minh";
  const date = useMemo(
    () => new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone }),
    [timeZone],
  );
  const list = useInfiniteQuery({
    queryKey: ["recordings", spaceId, userId],
    queryFn: ({ pageParam }) => api.listSpaceRecordings(spaceId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    gcTime: 0,
    retry: false,
  });
  const [downloading, setDownloading] = useState<string | null>(null);
  const [removing, setRemoving] = useState<RecordingDto | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [failure, setFailure] = useState<{ id: string; message: string } | null>(null);
  const [lostAccess, setLostAccess] = useState(false);
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const download = async (id: string) => {
    if (downloading) return;
    setDownloading(id);
    setFailure(null);
    try {
      const result = await api.recordingDownloadUrl(id);
      if (!active.current) return;
      const url = new URL(result.url);
      if (
        (url.protocol !== "https:" &&
          !(url.protocol === "http:" && url.origin === new URL(API_URL).origin)) ||
        !(Date.parse(result.expiresAt) > Date.now())
      )
        throw new Error("Invalid download link");
      const link = document.createElement("a");
      link.href = url.href;
      link.rel = "noreferrer";
      link.download = `recording-${id}.mp4`;
      link.hidden = true;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
      }
    } catch (error) {
      if (denied(error)) setLostAccess(true);
      else
        setFailure({
          id,
          message:
            error instanceof ApiError && error.status === 404
              ? "Bản ghi không còn khả dụng."
              : "Không tải được bản ghi. Hãy thử lại.",
        });
    } finally {
      setDownloading(null);
    }
  };

  const confirmRemove = async () => {
    if (!removing || removeBusy) return;
    setRemoveBusy(true);
    try {
      await api.deleteRecording(removing.recordingId);
      toast.success("Đã xoá bản ghi.");
      await queryClient.invalidateQueries({ queryKey: ["recordings", spaceId, userId] });
      setRemoving(null);
    } catch (error) {
      if (denied(error)) setLostAccess(true);
      else toast.error("Chưa xoá được bản ghi. Hãy thử lại.");
    } finally {
      setRemoveBusy(false);
    }
  };

  if (lostAccess || denied(list.error) || (list.error instanceof ApiError && list.error.status === 404))
    return <NoAccess />;
  if (list.isPending)
    return (
      <p className={styles.info} role="status">
        Đang tải bản ghi…
      </p>
    );
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  if (!items.length && !list.isError)
    return (
      <EmptyState
        illustration={<Icon icon={Film} />}
        message="Chưa có bản ghi nào trong 30 ngày qua."
        action={{ label: "Làm mới", onClick: () => void list.refetch(), loading: list.isFetching }}
      />
    );
  return (
    <div className={styles.list}>
      <p className={styles.info}>Bản ghi được giữ trong 30 ngày sau khi kết thúc.</p>
      <ul>
        {items.map((item) => (
          <li key={item.recordingId}>
            <div className={styles.details}>
              <strong>{item.zoneName}</strong>
              <time dateTime={item.startedAt}>{date.format(new Date(item.startedAt))}</time>
              <span>Người ghi · {item.startedBy?.displayName ?? "Thành viên cũ"}</span>
              <span>
                MP4 · {duration(item.durationMs)}
                {item.sizeBytes === null ? null : ` · ${formatFileSize(item.sizeBytes)}`}
              </span>
              <span>Hết hạn {date.format(new Date(item.expiresAt))}</span>
            </div>
            <div className={styles.actions}>
              <Button
                variant="icon"
                shape="pill"
                aria-label={`Tải bản ghi ${item.zoneName}, ${date.format(new Date(item.startedAt))}`}
                loading={downloading === item.recordingId}
                disabled={downloading !== null}
                onClick={() => void download(item.recordingId)}
              >
                <Icon icon={Download} />
              </Button>
              {canDelete ? (
                <Button
                  variant="icon"
                  shape="pill"
                  aria-label={`Xoá bản ghi ${item.zoneName}, ${date.format(new Date(item.startedAt))}`}
                  onClick={() => setRemoving(item)}
                >
                  <Icon icon={Trash2} />
                </Button>
              ) : null}
            </div>
            {failure?.id === item.recordingId ? <p role="alert">{failure.message}</p> : null}
          </li>
        ))}
      </ul>
      {list.isError ? (
        <div role="alert">
          Không tải được danh sách bản ghi.
          <Button onClick={() => void (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())}>
            Thử lại
          </Button>
        </div>
      ) : list.hasNextPage ? (
        <Button loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          Xem thêm
        </Button>
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open && !removeBusy) setRemoving(null);
        }}
        title="Xoá bản ghi?"
        description={`Bản ghi ${removing?.zoneName ?? ""} sẽ biến mất khỏi danh sách và mọi người trong xóm không xem hay tải được nữa.`}
        confirmLabel="Xoá bản ghi"
        cancelLabel="Huỷ"
        tone="danger"
        loading={removeBusy}
        onConfirm={() => void confirmRemove()}
      />
    </div>
  );
}

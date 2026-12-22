"use client";

import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, ConfirmDialog, EmptyState, Icon } from "@xom/ui";
import { Download, Film, Loader, Lock, Play, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { API_URL, ApiError } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { formatFileSize } from "#src/lib/files/format-file-size.ts";
import {
  isPlayableUrl,
  listRecordingItems,
  type RecordingItem,
  removeRecording,
} from "#src/lib/recording/recording-source.ts";
import { useToast } from "#src/providers/toast.tsx";
import styles from "./recordings.module.css";

const PROCESSING_POLL_MS = 10_000;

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
    queryFn: ({ pageParam }) => listRecordingItems(spaceId, pageParam),
    refetchInterval: (query) =>
      query.state.data?.pages.some((page) => page.items.some((item) => item.status === "processing"))
        ? PROCESSING_POLL_MS
        : false,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    gcTime: 0,
    retry: false,
  });
  const [downloading, setDownloading] = useState<string | null>(null);
  const [playing, setPlaying] = useState<{ id: string; url: string } | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [removing, setRemoving] = useState<RecordingItem | null>(null);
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

  const play = async (id: string) => {
    if (opening) return;
    if (playing?.id === id) return setPlaying(null);
    setOpening(id);
    setFailure(null);
    try {
      const result = await api.getRecordingPlayback(id);
      if (!active.current) return;
      if (!isPlayableUrl(result.url, result.expiresAt, window.location.origin))
        throw new Error("Invalid playback link");
      setPlaying({ id, url: result.url });
    } catch (error) {
      if (denied(error)) setLostAccess(true);
      else
        setFailure({
          id,
          message:
            error instanceof ApiError && error.status === 404
              ? "Bản ghi không còn khả dụng."
              : "Không mở được bản ghi. Hãy thử lại.",
        });
    } finally {
      setOpening(null);
    }
  };
  const confirmRemove = async () => {
    if (!removing || removeBusy) return;
    setRemoveBusy(true);
    try {
      await removeRecording(removing.recordingId);
      if (playing?.id === removing.recordingId) setPlaying(null);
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
        {items.map((item) => {
          const label = `${item.zoneName}, ${date.format(new Date(item.startedAt))}`;
          const ready = item.status === "ready";
          return (
            <li key={item.recordingId}>
              <div className={styles.heading}>
                <strong>{item.zoneName}</strong>
                <time dateTime={item.startedAt}>{date.format(new Date(item.startedAt))}</time>
              </div>
              {ready ? (
                <div className={styles.actions}>
                  <Button
                    variant="icon"
                    shape="pill"
                    aria-label={`${playing?.id === item.recordingId ? "Đóng trình phát" : "Xem bản ghi"} ${label}`}
                    aria-pressed={playing?.id === item.recordingId}
                    loading={opening === item.recordingId}
                    disabled={opening !== null}
                    onClick={() => void play(item.recordingId)}
                  >
                    <Icon icon={playing?.id === item.recordingId ? X : Play} />
                  </Button>
                  <Button
                    variant="icon"
                    shape="pill"
                    aria-label={`Tải bản ghi ${label}`}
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
                      aria-label={`Xoá bản ghi ${label}`}
                      onClick={() => setRemoving(item)}
                    >
                      <Icon icon={Trash2} />
                    </Button>
                  ) : null}
                </div>
              ) : null}
              <dl className={styles.facts}>
                <dt>Người ghi:</dt>
                <dd>{item.startedBy?.displayName ?? "Thành viên cũ"}</dd>
                {ready ? (
                  <>
                    <dt>Thời lượng:</dt>
                    <dd>
                      {duration(item.durationMs)}
                      {item.sizeBytes === null ? "" : ` (${formatFileSize(item.sizeBytes)})`}
                    </dd>
                    <dt>Hết hạn:</dt>
                    <dd>{date.format(new Date(item.expiresAt))}</dd>
                  </>
                ) : null}
              </dl>
              {item.status === "processing" ? (
                <p className={styles.processing} role="status">
                  <Icon icon={Loader} className={styles.spinner} />
                  Đang xử lý video…
                </p>
              ) : item.status === "failed" ? (
                <p className={styles.failed} role="status">
                  Không xử lý được video.
                </p>
              ) : null}
              {playing?.id === item.recordingId ? (
                // biome-ignore lint/a11y/useMediaCaption: a meeting recording has no caption track
                <video
                  className={styles.player}
                  src={playing.url}
                  controls
                  autoPlay
                  playsInline
                  preload="metadata"
                  aria-label={`Bản ghi ${label}`}
                />
              ) : null}
              {failure?.id === item.recordingId ? <p role="alert">{failure.message}</p> : null}
            </li>
          );
        })}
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

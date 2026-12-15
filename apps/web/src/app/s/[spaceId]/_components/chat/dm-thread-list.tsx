"use client";

import type { DmThreadV2 } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { MessageCircle } from "lucide-react";
import { Avatar } from "#src/components/avatar.tsx";
import { formatChatTime } from "#src/lib/chat/format-chat-time.ts";
import styles from "./dm-thread-list.module.css";

export function dmPreviewText(thread: DmThreadV2) {
  const { text, chatImageIds, sender } = thread.lastMessage;
  if (text.trim()) return text;
  if (chatImageIds.length === 0) return "";
  const mine = sender.userId !== thread.withUser.userId;
  return `${mine ? "Bạn đã gửi" : "Đã gửi"} ${chatImageIds.length} ảnh`;
}

export function DmThreadList({
  threads,
  loading,
  error,
  hasMore,
  unread,
  onOpen,
  onLoadMore,
}: {
  threads: readonly DmThreadV2[];
  loading: boolean;
  error: string | null;
  hasMore: boolean;
  unread: ReadonlyMap<string, number>;
  onOpen: (thread: DmThreadV2) => void;
  onLoadMore: () => void;
}) {
  return (
    <div className={styles.list}>
      {error ? <p className={styles.error}>{error}</p> : null}
      {loading && threads.length === 0 ? <p className={styles.note}>Đang tải…</p> : null}
      {!loading && threads.length === 0 && !error ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon}>
            <Icon icon={MessageCircle} size={24} />
          </span>
          <p className={styles.emptyTitle}>Chưa có hội thoại trực tiếp.</p>
          <p className={styles.note}>Mở danh sách Người, chọn một người rồi bấm Nhắn tin.</p>
        </div>
      ) : null}
      {threads.map((thread) => {
        const unreadCount = unread.get(thread.withUser.userId) ?? 0;
        return (
          <button
            key={thread.withUser.userId}
            type="button"
            className={styles.thread}
            onClick={() => onOpen(thread)}
          >
            <Avatar userId={thread.withUser.userId} displayName={thread.withUser.displayName} size={32} />
            <span className={styles.text}>
              <span className={styles.top}>
                <span className={styles.name}>{thread.withUser.displayName}</span>
                <time className={styles.time} dateTime={thread.lastMessage.createdAt}>
                  {formatChatTime(Date.parse(thread.lastMessage.createdAt))}
                </time>
              </span>
              <span className={styles.bottom}>
                <span className={styles.preview} data-unread={unreadCount > 0 || undefined}>
                  {dmPreviewText(thread)}
                </span>
                {unreadCount > 0 ? (
                  <span className={styles.unread} role="img" aria-label={`${unreadCount} tin chưa đọc`}>
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                ) : null}
              </span>
            </span>
          </button>
        );
      })}
      {hasMore ? (
        <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={onLoadMore}>
          {loading ? "Đang tải…" : "Xem thêm"}
        </Button>
      ) : null}
    </div>
  );
}

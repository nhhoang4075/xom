"use client";

import type { DmThreadV2 } from "@xom/protocol";
import { Button, Icon } from "@xom/ui";
import { MessageCircle } from "lucide-react";
import { Avatar } from "#src/components/avatar.tsx";
import { formatChatTime } from "#src/lib/chat/format-chat-time.ts";
import styles from "./dm-thread-list.module.css";

export function DmThreadList({
  threads,
  loading,
  error,
  hasMore,
  onOpen,
  onLoadMore,
}: {
  threads: readonly DmThreadV2[];
  loading: boolean;
  error: string | null;
  hasMore: boolean;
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
      {threads.map((thread) => (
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
            <span className={styles.preview}>{thread.lastMessage.text}</span>
          </span>
          {thread.unreadCount > 0 ? (
            <span className={styles.unread} role="img" aria-label={`${thread.unreadCount} tin chưa đọc`}>
              {thread.unreadCount > 99 ? "99+" : thread.unreadCount}
            </span>
          ) : null}
        </button>
      ))}
      {hasMore ? (
        <Button type="button" variant="ghost" size="sm" disabled={loading} onClick={onLoadMore}>
          {loading ? "Đang tải…" : "Xem thêm"}
        </Button>
      ) : null}
    </div>
  );
}

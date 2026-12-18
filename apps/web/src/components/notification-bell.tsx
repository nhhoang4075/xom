"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Badge, Button, Icon, Popover } from "@xom/ui";
import { Bell } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useNotificationRead } from "#src/hooks/use-notification-read.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { notificationQueryKeys } from "#src/lib/notifications/notification-cache.ts";
import { notificationViewFromRest } from "#src/lib/notifications/notification-view.ts";
import { useAuth } from "#src/providers/auth.tsx";
import styles from "./notification-bell.module.css";
import { NotificationRow } from "./notification-row.tsx";

const BELL_LIMIT = 8;

export function NotificationBell({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const { me } = useAuth();
  const { markOne, markAll, isPending } = useNotificationRead();
  const unread = useQuery({
    queryKey: notificationQueryKeys.unreadCount,
    queryFn: () => api.unreadNotificationCount(),
    enabled: Boolean(me),
  });
  const notifications = useInfiniteQuery({
    queryKey: notificationQueryKeys.bell,
    queryFn: async ({ pageParam }) => {
      const page = await api.listNotifications({ cursor: pageParam, limit: BELL_LIMIT });
      return { ...page, items: page.items.map(notificationViewFromRest) };
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: open && Boolean(me),
  });
  const items = notifications.data?.pages.flatMap((page) => page.items).slice(0, BELL_LIMIT) ?? [];
  const unreadCount = unread.data?.unreadCount ?? 0;

  const selectNotification = (notificationId: string, isUnread: boolean) => {
    if (isUnread) markOne(notificationId);
    setOpen(false);
  };

  return (
    <Popover
      label="Thông báo"
      open={open}
      onOpenChange={setOpen}
      trigger={
        <button
          type="button"
          className={`${styles.trigger} ${className ?? ""}`}
          aria-label={unreadCount > 0 ? `Thông báo, ${unreadCount} chưa đọc` : "Thông báo"}
        >
          <Icon icon={Bell} />
          {unreadCount > 0 ? (
            <Badge className={styles.count} tone="accent" variant="count" count={unreadCount} max={99} />
          ) : null}
        </button>
      }
    >
      <div className={styles.head}>
        <span className={styles.title}>Thông báo</span>
        <button
          type="button"
          className={styles.markAll}
          disabled={unreadCount === 0 || isPending}
          onClick={() => markAll()}
        >
          Đánh dấu đã đọc hết
        </button>
      </div>
      {notifications.isPending ? <p className={styles.status}>Đang tải thông báo…</p> : null}
      {notifications.isError ? (
        <div className={styles.status}>
          <p role="alert">Không tải được thông báo.</p>
          <Button
            variant="secondary"
            size="sm"
            loading={notifications.isFetching}
            onClick={() => void notifications.refetch()}
          >
            Thử lại
          </Button>
        </div>
      ) : null}
      {!notifications.isPending && !notifications.isError && items.length === 0 ? (
        <p className={styles.empty}>Bạn chưa có thông báo nào</p>
      ) : null}
      {items.length > 0 ? (
        <div className={styles.list}>
          {items.map((notification) => (
            <NotificationRow
              key={notification.notificationId}
              notification={notification}
              compact
              onSelect={(item) => selectNotification(item.notificationId, item.readAt === null)}
            />
          ))}
        </div>
      ) : null}
      <Link href="/notifications" className={styles.all} onClick={() => setOpen(false)}>
        Xem tất cả thông báo
      </Link>
    </Popover>
  );
}

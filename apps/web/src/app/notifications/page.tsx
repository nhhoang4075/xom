"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Button, Card, CardTray, EmptyState, Icon } from "@xom/ui";
import { Bell, Check } from "lucide-react";
import { useEffect, useState } from "react";
import { NotificationRow } from "#src/components/notification-row.tsx";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import page from "#src/components/page.module.css";
import { useNotificationRead } from "#src/hooks/use-notification-read.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { notificationQueryKeys } from "#src/lib/notifications/notification-cache.ts";
import { groupNotificationsByDate } from "#src/lib/notifications/notification-groups.ts";
import { notificationViewFromRest } from "#src/lib/notifications/notification-view.ts";
import { useRequireMe } from "#src/providers/auth.tsx";
import styles from "./page.module.css";

const PAGE_SIZE = 20;
const DEFAULT_TIME_ZONE = "Asia/Ho_Chi_Minh";

export default function NotificationsPage() {
  const me = useRequireMe();
  const [now, setNow] = useState(() => Date.now());
  const { markOne, markAll, isPending } = useNotificationRead();
  const notifications = useInfiniteQuery({
    queryKey: notificationQueryKeys.page,
    queryFn: async ({ pageParam }) => {
      const result = await api.listNotifications({ cursor: pageParam, limit: PAGE_SIZE });
      return { ...result, items: result.items.map(notificationViewFromRest) };
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (result) => result.nextCursor ?? undefined,
    enabled: Boolean(me),
  });
  const unread = useQuery({
    queryKey: notificationQueryKeys.unreadCount,
    queryFn: () => api.unreadNotificationCount(),
    enabled: Boolean(me),
  });
  const settings = useQuery({
    queryKey: ["me", "settings"],
    queryFn: () => api.settings(),
    enabled: Boolean(me),
  });
  const items = notifications.data?.pages.flatMap((result) => result.items) ?? [];
  const groups = groupNotificationsByDate(items, settings.data?.timeZone ?? DEFAULT_TIME_ZONE, now);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  return (
    <OutsideFrame>
      <main className={`${page.page} ${styles.narrow}`}>
        <div className={page.between}>
          <h1 className={page.title3xl}>Thông báo</h1>
          <Button
            variant="ghost"
            size="sm"
            disabled={(unread.data?.unreadCount ?? 0) === 0 || isPending}
            onClick={() => markAll()}
          >
            <Icon icon={Check} size={16} />
            Đánh dấu đã đọc hết
          </Button>
        </div>
        {notifications.isPending ? <p className={styles.status}>Đang tải thông báo…</p> : null}
        {notifications.isError && !notifications.isFetchNextPageError ? (
          <div className={styles.error}>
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
          <CardTray>
            <Card>
              <EmptyState illustration={<Icon icon={Bell} size={24} />} message="Bạn chưa có thông báo nào" />
            </Card>
          </CardTray>
        ) : null}
        {groups.map((group) => (
          <section key={group.key} className={styles.group} aria-label={group.label}>
            <h2 className={styles.groupTitle}>{group.label}</h2>
            <Card padding="none">
              <ul className={styles.list}>
                {group.items.map((notification) => (
                  <li key={notification.notificationId}>
                    <NotificationRow
                      notification={notification}
                      onSelect={(item) => {
                        if (item.readAt === null) markOne(item.notificationId);
                      }}
                    />
                  </li>
                ))}
              </ul>
            </Card>
          </section>
        ))}
        {notifications.isFetchNextPageError ? (
          <p className={styles.error} role="alert">
            Không tải thêm được thông báo.
          </p>
        ) : null}
        {notifications.hasNextPage ? (
          <Button
            variant="secondary"
            loading={notifications.isFetchingNextPage}
            disabled={notifications.isFetching}
            onClick={() => void notifications.fetchNextPage()}
          >
            {notifications.isFetchNextPageError ? "Thử lại" : "Xem thêm"}
          </Button>
        ) : null}
      </main>
    </OutsideFrame>
  );
}

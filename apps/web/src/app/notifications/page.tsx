"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { MINUTE_MS } from "@xom/core/rules/time";
import { Button, Card, CardTray, Checkbox, EmptyState, Icon, SegmentedControl } from "@xom/ui";
import { Bell, Check } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { NotificationRow } from "#src/components/notification-row.tsx";
import { OutsideFrame } from "#src/components/outside-frame.tsx";
import page from "#src/components/page.module.css";
import { useNotificationRead } from "#src/hooks/use-notification-read.ts";
import { api } from "#src/lib/api/endpoints.ts";
import { DEFAULT_TIME_ZONE } from "#src/lib/calendar/zoned-time.ts";
import { notificationQueryKeys } from "#src/lib/notifications/notification-cache.ts";
import {
  filterNotifications,
  NOTIFICATION_FILTERS,
  type NotificationFilter,
  notificationEmptyMessage,
} from "#src/lib/notifications/notification-filters.ts";
import { groupNotificationsByDate } from "#src/lib/notifications/notification-groups.ts";
import { notificationViewFromRest } from "#src/lib/notifications/notification-view.ts";
import { useRequireMe } from "#src/providers/auth.tsx";
import styles from "./page.module.css";

const PAGE_SIZE = 20;

export default function NotificationsPage() {
  const me = useRequireMe();
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const { markOne, markAll, isPending } = useNotificationRead();
  const notifications = useInfiniteQuery({
    queryKey: unreadOnly ? notificationQueryKeys.unreadPage : notificationQueryKeys.page,
    queryFn: async ({ pageParam }) => {
      const result = await api.listNotifications({ unreadOnly, cursor: pageParam, limit: PAGE_SIZE });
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
  const pages = notifications.data?.pages;
  const timeZone = settings.data?.timeZone ?? DEFAULT_TIME_ZONE;
  const items = useMemo(() => pages?.flatMap((page) => page.items) ?? [], [pages]);
  const visible = useMemo(() => filterNotifications(items, filter, unreadOnly), [items, filter, unreadOnly]);
  const groups = useMemo(() => groupNotificationsByDate(visible, timeZone, now), [visible, timeZone, now]);
  const emptyMessage = notificationEmptyMessage(filter, unreadOnly, notifications.hasNextPage, items.length);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), MINUTE_MS);
    return () => clearInterval(timer);
  }, []);

  if (!me) return <main className={page.loading}>Đang tải…</main>;

  return (
    <OutsideFrame>
      <main className={`${page.page} ${styles.narrow}`}>
        <div className={`${page.between} ${styles.toolbar}`}>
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
        <div className={`${page.between} ${styles.toolbar}`}>
          <SegmentedControl<NotificationFilter>
            className={styles.filters}
            label="Lọc thông báo"
            options={NOTIFICATION_FILTERS}
            value={filter}
            onValueChange={setFilter}
          />
          <Checkbox
            label="Chỉ hiện thông báo chưa đọc"
            checked={unreadOnly}
            onChange={(event) => setUnreadOnly(event.currentTarget.checked)}
          />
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
        {notifications.isSuccess && !notifications.isFetchingNextPage && visible.length === 0 ? (
          <CardTray>
            <Card>
              <EmptyState illustration={<Icon icon={Bell} size={24} />} message={emptyMessage} />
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

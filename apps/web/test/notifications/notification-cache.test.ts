import { expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import {
  cacheNotificationCreated,
  type NotificationPages,
  notificationQueryKeys,
  optimisticallyMarkNotificationsRead,
  rollbackMarkNotificationsRead,
} from "#src/lib/notifications/notification-cache.ts";
import { filterNotifications } from "#src/lib/notifications/notification-filters.ts";
import type { NotificationCreatedMessage } from "#src/lib/notifications/notification-view.ts";

const created: NotificationCreatedMessage = {
  type: "notification:created",
  notification: {
    notificationId: "0194ef12-9a6b-7b39-ae29-31e62581c26c",
    kind: "mention",
    data: {
      channel: "space",
      spaceId: "0194ef12-9a6b-7b39-ae29-31e62581c26d",
      chatMessageId: "0194ef12-9a6b-7b39-ae29-31e62581c26e",
    },
    t: 1_800_000_000_000,
  },
  unreadCount: 4,
};

test("notification:created updates cached list pages and unread count", () => {
  const queryClient = new QueryClient();
  const current: NotificationPages = { pages: [{ items: [], nextCursor: null }], pageParams: [undefined] };
  queryClient.setQueryData(notificationQueryKeys.bell, current);
  queryClient.setQueryData(notificationQueryKeys.unreadCount, { unreadCount: 3 });

  cacheNotificationCreated(queryClient, created);

  const updated = queryClient.getQueryData<NotificationPages>(notificationQueryKeys.bell);
  expect(updated?.pages[0]?.items[0]).toMatchObject({
    notificationId: created.notification.notificationId,
    kind: "mention",
    readAt: null,
    t: created.notification.t,
  });
  expect(queryClient.getQueryData(notificationQueryKeys.unreadCount)).toEqual({ unreadCount: 4 });

  cacheNotificationCreated(queryClient, created);
  expect(
    queryClient.getQueryData<NotificationPages>(notificationQueryKeys.bell)?.pages[0]?.items,
  ).toHaveLength(1);
  queryClient.clear();
});

test("unread and full feeds keep independent cursors through realtime, reads and rollback", () => {
  const client = new QueryClient();
  const { page, unreadPage, unreadCount } = notificationQueryKeys;
  const old = { ...created.notification, notificationId: "old", readAt: null };
  const read = { ...old, notificationId: "read", readAt: new Date(old.t).toISOString() };
  client.setQueryData<NotificationPages>(page, {
    pages: [{ items: [read, old], nextCursor: "full-next" }],
    pageParams: [undefined],
  });
  client.setQueryData<NotificationPages>(unreadPage, {
    pages: [{ items: [old], nextCursor: "unread-next" }],
    pageParams: [undefined],
  });
  const full = () => client.getQueryData<NotificationPages>(page)?.pages[0];
  const unread = () => client.getQueryData<NotificationPages>(unreadPage)?.pages[0];
  const visibleIds = () =>
    filterNotifications(unread()?.items ?? [], "all", true).map((n) => n.notificationId);
  const id = created.notification.notificationId;
  cacheNotificationCreated(client, created);
  cacheNotificationCreated(client, created);
  expect(visibleIds()).toEqual([id, "old"]);
  expect(full()?.items.map((n) => n.notificationId)).toEqual([id, "read", "old"]);

  const one = optimisticallyMarkNotificationsRead(client, { all: false, notificationIds: [id] });
  expect(visibleIds()).toEqual(["old"]);
  expect(full()?.items[0]?.readAt).toBeString();
  expect(client.getQueryData(unreadCount)).toEqual({ unreadCount: 3 });
  rollbackMarkNotificationsRead(client, one);
  expect(visibleIds()).toEqual([id, "old"]);

  const all = optimisticallyMarkNotificationsRead(client, { all: true });
  expect(visibleIds()).toEqual([]);
  expect(full()?.items).toHaveLength(3);
  expect(client.getQueryData(unreadCount)).toEqual({ unreadCount: 0 });
  rollbackMarkNotificationsRead(client, all);
  expect(visibleIds()).toEqual([id, "old"]);
  expect(full()?.items[1]?.readAt).toBe(read.readAt);
  expect(client.getQueryData(unreadCount)).toEqual({ unreadCount: 4 });
  expect(full()?.nextCursor).toBe("full-next");
  expect(unread()?.nextCursor).toBe("unread-next");
  client.clear();
});

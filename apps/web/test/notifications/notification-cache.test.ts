import { expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import {
  cacheNotificationCreated,
  type NotificationPages,
  notificationQueryKeys,
} from "#src/lib/notifications/notification-cache.ts";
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

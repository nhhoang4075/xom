import type { InfiniteData, QueryClient, QueryKey } from "@tanstack/react-query";
import type {
  NotificationCreatedMessage,
  NotificationFeedPage,
  NotificationView,
} from "#src/lib/notifications/notification-view.ts";
import { notificationViewFromCreated } from "#src/lib/notifications/notification-view.ts";

export const notificationQueryKeys = {
  root: ["notifications"] as const,
  unreadCount: ["notifications", "unread-count"] as const,
  lists: ["notifications", "list"] as const,
  bell: ["notifications", "list", "bell"] as const,
  page: ["notifications", "list", "page"] as const,
  unreadPage: ["notifications", "list", "unread-page"] as const,
};

export type NotificationPages = InfiniteData<NotificationFeedPage>;
export type UnreadNotificationCount = { unreadCount: number };

export function updateNotificationListCache(
  current: NotificationPages | undefined,
  message: NotificationCreatedMessage,
): NotificationPages | undefined {
  if (!current || current.pages.length === 0) return current;
  if (
    current.pages.some((page) =>
      page.items.some((item) => item.notificationId === message.notification.notificationId),
    )
  )
    return current;
  const notification = notificationViewFromCreated(message.notification);
  return {
    ...current,
    pages: current.pages.map((page, index) =>
      index === 0 ? { ...page, items: [notification, ...page.items] } : page,
    ),
  };
}

export function cacheNotificationCreated(
  queryClient: QueryClient,
  message: NotificationCreatedMessage,
): void {
  const notification = notificationViewFromCreated(message.notification);
  const seed: NotificationPages = {
    pages: [{ items: [notification], nextCursor: null }],
    pageParams: [undefined],
  };
  const lists = queryClient.getQueriesData<NotificationPages>({ queryKey: notificationQueryKeys.lists });
  for (const [queryKey, current] of lists) {
    queryClient.setQueryData<NotificationPages>(
      queryKey,
      current ? updateNotificationListCache(current, message) : seed,
    );
  }
  if (!queryClient.getQueryData<NotificationPages>(notificationQueryKeys.bell)) {
    queryClient.setQueryData<NotificationPages>(notificationQueryKeys.bell, seed);
    void queryClient.invalidateQueries({ queryKey: notificationQueryKeys.bell, refetchType: "none" });
  }
  void queryClient.invalidateQueries({ queryKey: notificationQueryKeys.lists });
  queryClient.setQueryData<UnreadNotificationCount>(notificationQueryKeys.unreadCount, {
    unreadCount: message.unreadCount,
  });
}

export type NotificationReadRequest = { all: true } | { all: false; notificationIds: string[] };

export type NotificationReadSnapshot = {
  lists: Array<[QueryKey, NotificationPages | undefined]>;
  unreadCount: UnreadNotificationCount | undefined;
  readAtById: Map<string, string | null>;
};

function matchingItems(
  pages: NotificationPages | undefined,
  request: NotificationReadRequest,
): NotificationView[] {
  if (!pages) return [];
  const ids = request.all ? null : new Set(request.notificationIds);
  return pages.pages.flatMap((page) => page.items).filter((item) => !ids || ids.has(item.notificationId));
}

function readAtForItems(items: readonly NotificationView[]): Map<string, string | null> {
  const readAtById = new Map<string, string | null>();
  for (const item of items) {
    if (item.readAt === null) readAtById.set(item.notificationId, null);
  }
  return readAtById;
}

function applyReadAt(
  current: NotificationPages | undefined,
  request: NotificationReadRequest,
  readAt: string,
): NotificationPages | undefined {
  if (!current) return current;
  const ids = request.all ? null : new Set(request.notificationIds);
  return {
    ...current,
    pages: current.pages.map((page) => ({
      ...page,
      items: page.items.map((item) =>
        (!ids || ids.has(item.notificationId)) && item.readAt === null ? { ...item, readAt } : item,
      ),
    })),
  };
}

function restoreReadAt(
  current: NotificationPages | undefined,
  readAtById: ReadonlyMap<string, string | null>,
): NotificationPages | undefined {
  if (!current || readAtById.size === 0) return current;
  return {
    ...current,
    pages: current.pages.map((page) => ({
      ...page,
      items: page.items.map((item) =>
        readAtById.has(item.notificationId)
          ? { ...item, readAt: readAtById.get(item.notificationId) ?? null }
          : item,
      ),
    })),
  };
}

export function optimisticallyMarkNotificationsRead(
  queryClient: QueryClient,
  request: NotificationReadRequest,
): NotificationReadSnapshot {
  const lists = queryClient.getQueriesData<NotificationPages>({ queryKey: notificationQueryKeys.lists });
  const unreadCount = queryClient.getQueryData<UnreadNotificationCount>(notificationQueryKeys.unreadCount);
  const readAtById = readAtForItems(lists.flatMap(([, pages]) => matchingItems(pages, request)));
  for (const [queryKey] of lists) {
    queryClient.setQueryData<NotificationPages>(queryKey, (current) =>
      applyReadAt(current, request, new Date().toISOString()),
    );
  }
  if (unreadCount) {
    const decrement = request.all ? unreadCount.unreadCount : readAtById.size;
    queryClient.setQueryData<UnreadNotificationCount>(notificationQueryKeys.unreadCount, {
      unreadCount: request.all ? 0 : Math.max(0, unreadCount.unreadCount - decrement),
    });
  }
  return { lists, unreadCount, readAtById };
}

export function rollbackMarkNotificationsRead(
  queryClient: QueryClient,
  snapshot: NotificationReadSnapshot,
): void {
  for (const [queryKey] of snapshot.lists) {
    queryClient.setQueryData<NotificationPages>(queryKey, (current) =>
      restoreReadAt(current, snapshot.readAtById),
    );
  }
  if (snapshot.unreadCount) queryClient.setQueryData(notificationQueryKeys.unreadCount, snapshot.unreadCount);
}

import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useOptimisticAction } from "#src/hooks/use-optimistic-action.ts";
import { api } from "#src/lib/api/endpoints.ts";
import {
  type NotificationReadRequest,
  type NotificationReadSnapshot,
  notificationQueryKeys,
  optimisticallyMarkNotificationsRead,
  rollbackMarkNotificationsRead,
} from "#src/lib/notifications/notification-cache.ts";

export function useNotificationRead() {
  const queryClient = useQueryClient();
  const { run, isPending } = useOptimisticAction<NotificationReadRequest, NotificationReadSnapshot>({
    queryKey: notificationQueryKeys.root,
    save: (request) =>
      api.markNotificationsRead(request.all ? { all: true } : { notificationIds: request.notificationIds }),
    optimistic: async (request) => {
      await queryClient.cancelQueries({ queryKey: notificationQueryKeys.root });
      return optimisticallyMarkNotificationsRead(queryClient, request);
    },
    rollback: (_request, snapshot) => rollbackMarkNotificationsRead(queryClient, snapshot),
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: notificationQueryKeys.lists }),
        queryClient.invalidateQueries({ queryKey: notificationQueryKeys.unreadCount }),
      ]);
    },
  });
  const markOne = useCallback(
    (notificationId: string) => run({ all: false, notificationIds: [notificationId] }),
    [run],
  );
  const markAll = useCallback(() => run({ all: true }), [run]);
  return { markOne, markAll, isPending };
}

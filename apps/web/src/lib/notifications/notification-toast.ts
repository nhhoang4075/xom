import type { NotificationView } from "#src/lib/notifications/notification-view.ts";

export type OpenChat = {
  spaceId: string;
  channel: "space" | "zone" | "direct";
  zoneId: string | null;
  visible: boolean;
};

function dataId(notification: Pick<NotificationView, "data">, key: string): string | null {
  const value = notification.data[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function shouldShowNotificationToast(
  notification: Pick<NotificationView, "kind" | "data">,
  openChat: OpenChat | null,
  currentSpaceId?: string,
): boolean {
  if (notification.kind === "meetup_starting" && dataId(notification, "spaceId") === currentSpaceId)
    return false;
  if (notification.kind !== "mention" || !openChat?.visible) return true;
  const spaceId = dataId(notification, "spaceId");
  const channel = notification.data.channel;
  const zoneId = dataId(notification, "zoneId");
  if (!spaceId || (channel !== "space" && channel !== "zone")) return true;
  return !(
    openChat.spaceId === spaceId &&
    openChat.channel === channel &&
    (channel !== "zone" || openChat.zoneId === zoneId)
  );
}

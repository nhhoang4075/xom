import type { Notification, ServerMessage } from "@xom/protocol";

export type NotificationCreatedMessage = Extract<ServerMessage, { type: "notification:created" }>;

export type NotificationView = {
  notificationId: string;
  kind: Notification["kind"];
  actor?: Notification["actor"];
  spaceId?: string | null;
  data: Record<string, unknown>;
  readAt: string | null;
  createdAt?: string;
  t: number;
};

export type NotificationFeedPage = {
  items: NotificationView[];
  nextCursor: string | null;
};

export function notificationViewFromRest(notification: Notification): NotificationView {
  return { ...notification, t: Date.parse(notification.createdAt) };
}

export function notificationViewFromCreated(
  notification: NotificationCreatedMessage["notification"],
): NotificationView {
  return { ...notification, readAt: null, t: notification.t };
}

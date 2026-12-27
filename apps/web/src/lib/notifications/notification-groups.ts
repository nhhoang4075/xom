import { dayIndex, weekStartDay } from "@xom/core/rules/time";
import type { NotificationView } from "#src/lib/notifications/notification-view.ts";

export type NotificationGroupKey = "today" | "this-week" | "older";

export type NotificationGroup = {
  key: NotificationGroupKey;
  label: string;
  items: NotificationView[];
};

export function groupNotificationsByDate(
  notifications: readonly NotificationView[],
  timeZone: string,
  now = Date.now(),
): NotificationGroup[] {
  if (notifications.length === 0) return [];
  const today = dayIndex(now, timeZone);
  const monday = weekStartDay(today);
  const grouped = new Map<NotificationGroupKey, NotificationView[]>([
    ["today", []],
    ["this-week", []],
    ["older", []],
  ]);
  for (const notification of notifications) {
    const day = dayIndex(notification.t, timeZone);
    const key: NotificationGroupKey =
      day === today ? "today" : day >= monday && day < today ? "this-week" : "older";
    grouped.get(key)?.push(notification);
  }
  const labels: Record<NotificationGroupKey, string> = {
    today: "Hôm nay",
    "this-week": "Tuần này",
    older: "Cũ hơn",
  };
  return [...grouped]
    .filter(([, items]) => items.length > 0)
    .map(([key, items]) => ({ key, label: labels[key], items }));
}

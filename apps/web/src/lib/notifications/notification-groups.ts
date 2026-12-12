import type { NotificationView } from "#src/lib/notifications/notification-view.ts";

export type NotificationGroupKey = "today" | "this-week" | "older";

export type NotificationGroup = {
  key: NotificationGroupKey;
  label: string;
  items: NotificationView[];
};

function dateKey(timestamp: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(timestamp));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((value) => value.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function dayOrdinal(key: string): number {
  const [year, month, day] = key.split("-").map(Number);
  return Math.floor(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1) / 86_400_000);
}

export function groupNotificationsByDate(
  notifications: readonly NotificationView[],
  timeZone: string,
  now = Date.now(),
): NotificationGroup[] {
  const today = dateKey(now, timeZone);
  const todayOrdinal = dayOrdinal(today);
  const mondayOrdinal = todayOrdinal - ((new Date(todayOrdinal * 86_400_000).getUTCDay() + 6) % 7);
  const grouped = new Map<NotificationGroupKey, NotificationView[]>([
    ["today", []],
    ["this-week", []],
    ["older", []],
  ]);
  for (const notification of notifications) {
    const ordinal = dayOrdinal(dateKey(notification.t, timeZone));
    const key: NotificationGroupKey =
      ordinal === todayOrdinal
        ? "today"
        : ordinal >= mondayOrdinal && ordinal < todayOrdinal
          ? "this-week"
          : "older";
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

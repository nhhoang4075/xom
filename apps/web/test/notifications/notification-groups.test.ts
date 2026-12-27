import { expect, test } from "bun:test";
import { groupNotificationsByDate } from "#src/lib/notifications/notification-groups.ts";
import type { NotificationView } from "#src/lib/notifications/notification-view.ts";

function notice(iso: string): NotificationView {
  return { notificationId: iso, kind: "mention", data: {}, t: Date.parse(iso), readAt: null };
}

test("S17 keeps feed order and uses local Monday even when the week crosses New Year", () => {
  const today = notice("2026-12-31T17:00:00Z");
  const previous = notice("2026-12-31T16:59:59Z");
  const monday = notice("2026-12-27T17:00:00Z");
  const sunday = notice("2026-12-27T16:59:59Z");
  const items = [today, previous, monday, sunday];
  expect(groupNotificationsByDate(items, "Asia/Ho_Chi_Minh", Date.parse("2027-01-01T01:00:00Z"))).toEqual([
    { key: "today", label: "Hôm nay", items: [today] },
    { key: "this-week", label: "Tuần này", items: [previous, monday] },
    { key: "older", label: "Cũ hơn", items: [sunday] },
  ]);
});

test("the same notification changes groups at local midnight and when the account time zone changes", () => {
  const items = [notice("2026-12-27T16:59:59Z")];
  const midnight = Date.parse("2026-12-27T17:00:00Z");
  const groups = (zone: string, now: number) => groupNotificationsByDate(items, zone, now).map((g) => g.key);
  expect(groups("Asia/Ho_Chi_Minh", midnight - 1)).toEqual(["today"]);
  expect(groups("Asia/Ho_Chi_Minh", midnight)).toEqual(["older"]);
  expect(groups("America/New_York", midnight)).toEqual(["today"]);
  expect(groups("Asia/Ho_Chi_Minh", midnight)).toEqual(["older"]);
});

test("a 25-hour Sunday includes both instances of the repeated local hour", () => {
  const items = [
    notice("2026-11-01T06:30:00Z"),
    notice("2026-11-01T05:30:00Z"),
    notice("2026-11-01T04:00:00Z"),
  ];
  const now = Date.parse("2026-11-02T04:59:59Z");
  expect(groupNotificationsByDate(items, "America/New_York", now)).toEqual([
    { key: "today", label: "Hôm nay", items },
  ]);
});

test("empty filters produce no date headings", () => {
  expect(groupNotificationsByDate([], "Asia/Ho_Chi_Minh")).toEqual([]);
});

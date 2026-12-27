import { describe, expect, test } from "bun:test";
import { NOTIFICATION_KINDS } from "@xom/protocol";
import { updateNotificationListCache } from "#src/lib/notifications/notification-cache.ts";
import {
  filterNotifications,
  notificationEmptyMessage,
} from "#src/lib/notifications/notification-filters.ts";
import { groupNotificationsByDate } from "#src/lib/notifications/notification-groups.ts";
import type { NotificationView } from "#src/lib/notifications/notification-view.ts";

const now = Date.parse("2026-12-18T02:00:00Z");

function item(kind: NotificationView["kind"], t = now): NotificationView {
  return { notificationId: kind, kind, data: {}, t, readAt: null };
}

describe("S17 notification filters", () => {
  const all = NOTIFICATION_KINDS.map((kind) => item(kind));

  test("all includes every protocol kind in feed order", () => {
    expect(filterNotifications(all, "all")).toEqual(all);
  });

  test("unread status combines with each category without changing the original feed", () => {
    const readAt = new Date(now).toISOString();
    const read = all.map((entry) => ({ ...entry, notificationId: `read-${entry.kind}`, readAt }));
    const mixed = [...read, ...all];
    expect(filterNotifications(mixed, "all", true)).toEqual(all);
    expect(filterNotifications(mixed, "mentions", true)).toEqual(filterNotifications(all, "mentions"));
    expect(filterNotifications(mixed, "events", true)).toEqual(filterNotifications(all, "events"));
    expect(filterNotifications(mixed, "spaces", true)).toEqual(filterNotifications(all, "spaces"));
    expect(filterNotifications(mixed, "all", false)).toEqual([...read, ...all]);
  });

  test("empty unread views distinguish a partial page from an exhausted list", () => {
    expect(notificationEmptyMessage("events", true, true, 20)).toBe(
      "Chưa có thông báo phù hợp trong các mục đã tải",
    );
    expect(notificationEmptyMessage("events", true, false, 20)).toBe(
      "Không có thông báo chưa đọc trong nhóm này",
    );
    expect(notificationEmptyMessage("all", true, false, 0)).toBe("Bạn không có thông báo chưa đọc");
    expect(notificationEmptyMessage("all", false, false, 0)).toBe("Bạn chưa có thông báo nào");
  });

  test("mentions include @all and replies, even after they have been read", () => {
    const everyone = { ...item("mention"), data: { mentionAll: true } };
    const read = { ...item("comment_replied"), readAt: new Date(now).toISOString() };
    const direct = item("mention");
    const messages = [item("chat_dm"), everyone, item("post_commented"), read, direct];
    expect(filterNotifications(messages, "mentions")).toEqual([everyone, read, direct]);
  });

  test("event notifications include invitations, reminders, comments and recaps", () => {
    expect(filterNotifications(all, "events").map((entry) => entry.kind)).toEqual([
      "meetup_invited",
      "meetup_starting",
      "meetup_commented",
      "recap_ready",
    ]);
  });

  test("space activity excludes personal messages and social interactions", () => {
    const spaces = filterNotifications(all, "spaces");
    expect(spaces.map((entry) => entry.kind)).toContain("space_invited");
    expect(spaces.map((entry) => entry.kind)).toContain("member_joined");
    const categorized = [
      ...spaces,
      ...filterNotifications(all, "events"),
      ...filterNotifications(all, "mentions"),
    ];
    expect(all.filter((entry) => !categorized.includes(entry)).map((entry) => entry.kind)).toEqual([
      "followed",
      "post_commented",
      "post_reacted",
      "thanks_received",
      "chat_dm",
    ]);
  });

  test("a match on a later page keeps its local date group without empty headings", () => {
    const first = [item("mention"), item("followed")];
    const older = item("meetup_invited", Date.parse("2026-12-17T16:59:00Z"));
    expect(filterNotifications(first, "events")).toEqual([]);
    const loaded = [...first, older];
    const visible = filterNotifications(loaded, "events");
    const groups = groupNotificationsByDate(visible, "Asia/Ho_Chi_Minh", now);
    expect(groups.map(({ key, items }) => ({ key, items }))).toEqual([{ key: "this-week", items: [older] }]);
    expect(filterNotifications(loaded, "all")).toEqual([...first, older]);
  });

  test("incoming notifications respect the current filter and preserve pagination", () => {
    const pages = { pages: [{ items: [item("followed")], nextCursor: "older" }], pageParams: [undefined] };
    const updated = updateNotificationListCache(pages, {
      type: "notification:created",
      unreadCount: 2,
      notification: {
        notificationId: "0194ef12-9a6b-7b39-ae29-31e62581c26c",
        kind: "mention",
        t: now,
        data: {},
      },
    });
    const items = updated?.pages.flatMap((page) => page.items) ?? [];
    expect(filterNotifications(items, "mentions").map((entry) => entry.kind)).toEqual(["mention"]);
    expect(filterNotifications(items, "events")).toEqual([]);
    expect(updated?.pages[0]?.nextCursor).toBe("older");
    expect(pages.pages[0]?.items).toHaveLength(1);
  });
});

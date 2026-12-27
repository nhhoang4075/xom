import { expect, test } from "bun:test";
import { notificationTarget } from "#src/lib/notifications/notification-display.ts";
import type { NotificationView } from "#src/lib/notifications/notification-view.ts";

test("meetup invites and comments open the meetup", () => {
  for (const kind of ["meetup_invited", "meetup_commented"] as const) {
    const notification = { kind, actor: null, spaceId: "s", data: { meetupId: "m" } };
    expect(notificationTarget(notification as unknown as NotificationView)).toBe("/s/s/meetups/m");
  }
});

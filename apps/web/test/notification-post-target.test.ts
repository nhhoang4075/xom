import { expect, test } from "bun:test";
import { notificationTarget } from "#src/lib/notifications/notification-display.ts";
import type { NotificationView } from "#src/lib/notifications/notification-view.ts";

test("post notifications open the feed, where the post is shown", () => {
  for (const kind of ["post_commented", "post_reacted"] as const)
    for (const spaceId of [null, "s"]) {
      const notification = { kind, actor: null, spaceId, data: {} } as unknown as NotificationView;
      expect(notificationTarget(notification)).toBe("/home");
    }
});

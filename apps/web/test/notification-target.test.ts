import { expect, test } from "bun:test";
import { notificationTarget } from "#src/lib/notifications/notification-display.ts";
import type { NotificationView } from "#src/lib/notifications/notification-view.ts";

const followed = (actor: NotificationView["actor"]) =>
  ({ kind: "followed", actor, spaceId: null, data: {} }) as unknown as NotificationView;

test("a follow notification opens the follower's profile", () => {
  const actor = { userId: "u", handle: "vy", displayName: "Vy", photoKey: null };
  expect(notificationTarget(followed(actor))).toBe("/u/vy");
  expect(notificationTarget(followed(null))).toBeNull();
});

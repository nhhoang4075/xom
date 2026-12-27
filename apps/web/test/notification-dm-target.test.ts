import { expect, test } from "bun:test";
import { notificationTarget } from "#src/lib/notifications/notification-display.ts";
import type { NotificationView } from "#src/lib/notifications/notification-view.ts";

const actor = { userId: "u", handle: "vy", displayName: "Vy", photoKey: null };
const dm = (spaceId: string | null) =>
  ({ kind: "chat_dm", actor, spaceId, data: { senderId: "u" } }) as unknown as NotificationView;

test("a direct message opens the chat, or the sender's profile outside a xóm", () => {
  expect(notificationTarget(dm("s"))).toBe("/s/s?dm=u");
  expect(notificationTarget(dm(null))).toBe("/u/vy");
});

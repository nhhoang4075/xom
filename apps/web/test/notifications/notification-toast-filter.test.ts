import { expect, test } from "bun:test";
import { shouldShowNotificationToast } from "#src/lib/notifications/notification-toast.ts";

const mention = {
  kind: "mention" as const,
  data: {
    channel: "zone",
    spaceId: "space-id",
    zoneId: "zone-id",
    chatMessageId: "chat-message-id",
  },
};

test("a mention toast stays quiet while the user reads the same open chat channel", () => {
  expect(
    shouldShowNotificationToast(mention, {
      spaceId: "space-id",
      channel: "zone",
      zoneId: "zone-id",
      visible: true,
    }),
  ).toBe(false);
});

test("a mention toast appears when the user is not reading that exact channel", () => {
  expect(
    shouldShowNotificationToast(mention, {
      spaceId: "space-id",
      channel: "zone",
      zoneId: "another-zone-id",
      visible: true,
    }),
  ).toBe(true);
  expect(
    shouldShowNotificationToast(mention, {
      spaceId: "space-id",
      channel: "zone",
      zoneId: "zone-id",
      visible: false,
    }),
  ).toBe(true);
});

test("non-mention notifications are not suppressed by the chat filter", () => {
  expect(shouldShowNotificationToast({ kind: "chat_dm", data: {} }, null)).toBe(true);
});

test("an event reminder of the open xóm leaves its toast to meetup:starting", () => {
  const reminder = { kind: "meetup_starting" as const, data: { spaceId: "space-1" } };
  expect(shouldShowNotificationToast(reminder, null, "space-1")).toBe(false);
  expect(shouldShowNotificationToast(reminder, null, "space-2")).toBe(true);
});

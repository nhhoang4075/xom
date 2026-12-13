import { expect, test } from "bun:test";
import { NOTIFICATION_KINDS } from "@xom/protocol";
import {
  notificationIcon,
  notificationTarget,
  notificationText,
} from "#src/lib/notifications/notification-display.ts";
import type { NotificationView } from "#src/lib/notifications/notification-view.ts";

const notification = (
  kind: NotificationView["kind"],
  data: Record<string, unknown> = {},
): NotificationView => ({
  notificationId: "0194ef12-9a6b-7b39-ae29-31e62581c26c",
  kind,
  actor: null,
  data,
  readAt: null,
  t: 1_800_000_000_000,
});

test("every notification kind has display text and an icon", () => {
  for (const kind of NOTIFICATION_KINDS) {
    expect(notificationText(notification(kind))).not.toBe("");
    expect(notificationIcon(kind)).toBeDefined();
  }
});

test("a mention uses its channel for text and its payload ids for the xóm chat target", () => {
  const mention = notification("mention", {
    channel: "zone",
    spaceId: "0194ef12-9a6b-7b39-ae29-31e62581c26d",
    zoneId: "0194ef12-9a6b-7b39-ae29-31e62581c26e",
    chatMessageId: "0194ef12-9a6b-7b39-ae29-31e62581c26f",
  });
  expect(notificationText(mention)).toBe("Bạn được nhắc tên trong chat phòng");
  expect(notificationTarget(mention)).toBe(
    "/s/0194ef12-9a6b-7b39-ae29-31e62581c26d?chatMessageId=0194ef12-9a6b-7b39-ae29-31e62581c26f",
  );
});

test("a notification without a xóm id has no invented target", () => {
  expect(
    notificationTarget(notification("mention", { chatMessageId: "0194ef12-9a6b-7b39-ae29-31e62581c26f" })),
  ).toBeNull();
});

test("an event reminder names the event and its target walks to the room", () => {
  const reminder = {
    ...notification("meetup_starting", {
      title: "Workshop Git",
      zoneId: "0194ef12-9a6b-7b39-ae29-31e62581c26e",
    }),
    spaceId: "0194ef12-9a6b-7b39-ae29-31e62581c26d",
  };
  expect(notificationText(reminder)).toBe("Workshop Git bắt đầu sau 10 phút");
  expect(notificationTarget(reminder)).toBe(
    "/s/0194ef12-9a6b-7b39-ae29-31e62581c26d?goto=0194ef12-9a6b-7b39-ae29-31e62581c26e",
  );
});

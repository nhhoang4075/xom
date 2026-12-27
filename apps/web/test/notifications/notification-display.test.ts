import { expect, test } from "bun:test";
import { NOTIFICATION_KINDS } from "@xom/protocol";
import {
  formatNotificationTime,
  notificationGoTo,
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

test("notification times keep their minute, hour and day labels as the clock advances", () => {
  const t = Date.parse("2026-12-27T12:00:00Z");
  expect(formatNotificationTime(t, t + 59_000)).toBe("Dưới 1 phút trước");
  expect(formatNotificationTime(t, t + 60_000)).toBe("1 phút trước");
  expect(formatNotificationTime(t, t + 3_600_000)).toBe("1 giờ trước");
  expect(formatNotificationTime(t, t + 7 * 86_400_000)).toBe("7 ngày trước");
});

test("every notification kind has display text and an icon", () => {
  for (const kind of NOTIFICATION_KINDS) {
    expect(notificationText(notification(kind))).not.toBe("");
    expect(notificationIcon(kind)).toBeDefined();
  }
});

test("an event reminder names the event, the minutes left when it was sent and the room", () => {
  const startsAt = 1_800_000_000_000 + 10 * 60_000;
  expect(
    notificationText(
      notification("meetup_starting", { title: "Workshop Git", zoneName: "Sân khấu", startsAt }),
    ),
  ).toBe("Workshop Git bắt đầu sau 10 phút · Sân khấu");
  expect(
    notificationText(notification("meetup_starting", { title: "Workshop Git", zoneName: null, startsAt })),
  ).toBe("Workshop Git bắt đầu sau 10 phút");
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

test("a new join request opens the requests tab of the xóm administration", () => {
  const spaceId = "0194ef12-9a6b-7b39-ae29-31e62581c26d";
  expect(notificationTarget(notification("join.requested", { spaceId }))).toBe(
    `/s/${spaceId}/admin?tab=join-requests`,
  );
  expect(notificationTarget(notification("join.resolved", { spaceId }))).toBe(`/s/${spaceId}`);
});

test("a notification without a xóm id has no invented target", () => {
  expect(
    notificationTarget(notification("mention", { chatMessageId: "0194ef12-9a6b-7b39-ae29-31e62581c26f" })),
  ).toBeNull();
});

test("an event reminder walks to its room until the event has ended", () => {
  const data = {
    spaceId: "0194ef12-9a6b-7b39-ae29-31e62581c26d",
    zoneId: "0194ef12-9a6b-7b39-ae29-31e62581c26e",
    meetupId: "0194ef12-9a6b-7b39-ae29-31e62581c26f",
    startsAt: Date.now(),
    endsAt: Date.now() + 60_000,
  };
  const goTo = `/s/${data.spaceId}?goToMeetup=${data.meetupId}&startsAt=${data.startsAt}`;
  const reminder = notification("meetup_starting", data);
  expect(notificationTarget(reminder)).toBe(goTo);
  expect(notificationGoTo(reminder, data.endsAt - 1)).toBe(goTo);
  expect(notificationGoTo(reminder, data.endsAt)).toBeNull();
  expect(notificationTarget(notification("meetup_starting", { ...data, endsAt: 0 }))).toBe(
    `/s/${data.spaceId}`,
  );
  expect(notificationGoTo(notification("meetup_starting", { ...data, zoneId: null }))).toBeNull();
  expect(notificationGoTo(notification("meetup_invited", data))).toBeNull();
});

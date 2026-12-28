import { expect, test } from "bun:test";
import { notificationTarget, notificationText } from "#src/lib/notifications/notification-display.ts";
import type { NotificationView } from "#src/lib/notifications/notification-view.ts";
import { joinNames, readRecapParam, recapHref } from "#src/lib/recap.ts";

const source = { kind: "meetup" as const, id: "0198f0a0-0000-7000-8000-000020261212" };

const ready = (data: Record<string, unknown>) =>
  ({ kind: "recap_ready", actor: null, spaceId: "s", data }) as unknown as NotificationView;

test("a recap link names its session and reads back", () => {
  const url = new URL(recapHref(source), "http://xom.test");
  expect(url.pathname).toBe("/home");
  expect(readRecapParam(url.searchParams.get("recap"))).toEqual(source);
});

test("a broken recap link opens nothing", () => {
  for (const value of [null, "", "meetup", "meetup:1", `party:${source.id}`])
    expect(readRecapParam(value)).toBeNull();
});

test("the notification names the session and opens its draft", () => {
  const notification = ready({ sourceKind: source.kind, sourceId: source.id, title: "Workshop Git" });
  expect(notificationText(notification)).toBe("Bản tóm tắt “Workshop Git” đã sẵn sàng");
  expect(notificationTarget(notification)).toBe(recapHref(source));
  expect(notificationTarget(ready({}))).toBe("/home");
});

test("names are joined the Vietnamese way", () => {
  expect(joinNames([])).toBe("");
  expect(joinNames(["Minh"])).toBe("Minh");
  expect(joinNames(["Minh", "Vy"])).toBe("Minh và Vy");
  expect(joinNames(["Minh", "Vy", "An"])).toBe("Minh, Vy và An");
});

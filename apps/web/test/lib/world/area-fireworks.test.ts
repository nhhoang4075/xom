import { expect, test } from "bun:test";
import { createMap, TEAM_OFFICE_MAP_DATA } from "@xom/core/sim";
import { PROTOCOL_VERSION, type ServerMessage } from "@xom/protocol";
import { notificationText } from "#src/lib/notifications/notification-display.ts";
import { shouldShowNotificationToast } from "#src/lib/notifications/notification-toast.ts";
import { notificationViewFromCreated } from "#src/lib/notifications/notification-view.ts";
import { WorldModel } from "#src/lib/world/model.ts";
import { worldViewSource } from "#src/lib/world/world-view-source.ts";

const snapshot = (opened = false): Extract<ServerMessage, { type: "space:snapshot" }> => ({
  type: "space:snapshot",
  spaceId: Bun.randomUUIDv7(),
  tick: 1,
  t: 1,
  protocolVersion: PROTOCOL_VERSION,
  self: { userId: Bun.randomUUIDv7(), shortId: 1, role: "member", resumed: false, focusSession: null },
  spaceLevel: 1,
  avatars: [],
  zones: [],
  areas: [
    { areaKey: "garden", state: opened ? "unlocked" : "locked" },
    { areaKey: "event-hall", state: "locked" },
  ],
  spaceItems: [],
  activeMeetups: [],
});
const unlock = { type: "area:unlocked", areaKey: "garden", questId: null, t: 2 } as const;

test("only a live unlock of a known locked area starts fireworks, once per area", () => {
  const model = new WorldModel();
  const other = new WorldModel();
  const source = worldViewSource(model);
  const initial = snapshot();
  model.apply(initial, 0);
  other.apply(initial, 0);
  model.apply({ ...unlock, areaKey: "unknown" }, 10);
  expect(source.areaUnlockedAt()).toBeNull();
  model.apply(unlock, 20);
  expect(source.areaUnlockedAt()).toBe(20);
  expect(worldViewSource(other).areaUnlockedAt()).toBeNull();
  expect(initial.areas[0]?.state).toBe("locked");
  model.setMap(createMap(TEAM_OFFICE_MAP_DATA));
  expect(model.simMap?.areas.find((a) => a.areaKey === "garden")?.unlocked).toBe(true);
  model.apply({ ...unlock, t: 3 }, 30);
  expect(source.areaUnlockedAt()).toBe(20);
  model.apply({ ...unlock, areaKey: "event-hall", questId: Bun.randomUUIDv7() }, 40);
  expect(source.areaUnlockedAt()).toBe(40);
});

test("restoration and redelivery on reconnect never replay fireworks", () => {
  const model = new WorldModel();
  const source = worldViewSource(model);
  const initial = snapshot();
  model.apply(initial, 0);
  model.apply(unlock, 10);
  model.apply({ ...initial, areas: snapshot(true).areas, self: { ...initial.self, resumed: true } }, 20);
  expect(source.areaUnlockedAt()).toBeNull();
  model.apply(unlock, 30);
  expect(source.areaUnlockedAt()).toBeNull();
});

test("the worker's area notification supplies the toast without triggering another animation", () => {
  const model = new WorldModel();
  const initial = snapshot();
  model.apply(initial, 0);
  const msg: Extract<ServerMessage, { type: "notification:created" }> = {
    type: "notification:created",
    notification: {
      notificationId: Bun.randomUUIDv7(),
      kind: "area_unlocked",
      data: { spaceId: initial.spaceId, areaKey: unlock.areaKey, questId: null },
      t: 2,
    },
    unreadCount: 1,
  };
  model.apply(msg, 10);
  const notification = notificationViewFromCreated(msg.notification);
  expect(shouldShowNotificationToast(notification, null, initial.spaceId)).toBe(true);
  expect(notificationText(notification)).toBe("Xóm vừa mở một khu mới");
  expect(worldViewSource(model).areaUnlockedAt()).toBeNull();
});

import { describe, expect, test } from "bun:test";
import { FakeNotifier, MemoryPresenceStore } from "@xom/adapters";
import type { BusEvent } from "@xom/protocol/bus";
import { FocusCheck } from "@xom/protocol/realtime";
import { mergeUserSettingsWithDefaults } from "@xom/services";
import {
  notificationPushPayload,
  sendPushToSubscriptions,
  shouldSendPushForMemberSettings,
  shouldSendPushForPresence,
  shouldSendPushNotification,
} from "#src/consumers/notification-push-notifier.ts";

const userId = "0194ef12-9a6b-7b39-ae29-31e62581c26c";
const notificationId = "0194ef12-9a6b-7b39-ae29-31e62581c26d";
const spaceId = "0194ef12-9a6b-7b39-ae29-31e62581c26e";
const chatMessageId = "0194ef12-9a6b-7b39-ae29-31e62581c26f";
const focusSessionId = "0194ef12-9a6b-7b39-ae29-31e62581c261";
const checkId = "0194ef12-9a6b-7b39-ae29-31e62581c262";
const settings = (overrides: Record<string, unknown> = {}) =>
  mergeUserSettingsWithDefaults(overrides, 0, new Date("2026-12-12T00:00:00.000Z"));
const logger = () => {
  const warnings: { message: string; extra: unknown }[] = [];
  return {
    warnings,
    value: {
      info() {},
      warn: (message: string, extra?: unknown) => warnings.push({ message, extra }),
      error() {},
    },
  };
};

function notificationEvent(
  kind: Extract<BusEvent, { type: "notification.created" }>["data"]["kind"],
  data: Record<string, unknown> = {},
): Extract<BusEvent, { type: "notification.created" }> {
  return {
    busEventId: "0194ef12-9a6b-7b39-ae29-31e62581c26a",
    type: "notification.created",
    v: 1,
    t: 1_800_000_000_000,
    spaceId,
    data: {
      notificationId,
      userId,
      kind,
      data: kind === "focus_check" ? { focusSessionId, checkId, ...data } : data,
    },
  };
}

function pushRequestedEvent(
  kind: Extract<BusEvent, { type: "notification.push_requested" }>["data"]["kind"],
  data: Record<string, unknown>,
): Extract<BusEvent, { type: "notification.push_requested" }> {
  return {
    busEventId: "0194ef12-9a6b-7b39-ae29-31e62581c263",
    type: "notification.push_requested",
    v: 1,
    t: 1_800_000_000_000,
    spaceId,
    data: { pushDeliveryId: `mention:${chatMessageId}:${userId}`, userId, kind, data },
  };
}

describe("notification push delivery", () => {
  test("respects push settings, focus check-in settings, and own-action exclusion", () => {
    expect(shouldSendPushNotification(userId, "mention", {}, settings())).toBe(true);
    expect(shouldSendPushNotification(userId, "meetup_starting", {}, settings())).toBe(true);
    expect(shouldSendPushNotification(userId, "post_commented", {}, settings())).toBe(false);
    expect(
      shouldSendPushNotification(
        userId,
        "mention",
        {},
        settings({ notifications: { mention: { push: false } } }),
      ),
    ).toBe(false);
    expect(
      shouldSendPushNotification(userId, "focus_check", {}, settings({ focus: { checkViaPush: false } })),
    ).toBe(false);
    expect(shouldSendPushNotification(userId, "chat_dm", { senderId: userId }, settings())).toBe(false);
    expect(
      shouldSendPushForMemberSettings("meetup_starting", { muteSpace: true, muteSpaceChat: false }),
    ).toBe(false);
    expect(
      shouldSendPushForMemberSettings(
        "meetup_starting",
        { muteSpace: true, muteSpaceChat: false },
        { answer: "yes" },
      ),
    ).toBe(true);
    expect(
      shouldSendPushForMemberSettings(
        "meetup_starting",
        { muteSpace: true, muteSpaceChat: false },
        { answer: "maybe" },
      ),
    ).toBe(false);
    expect(shouldSendPushForMemberSettings("knock", { muteSpace: true, muteSpaceChat: false })).toBe(true);
    expect(shouldSendPushForMemberSettings("chat_dm", { muteSpace: false, muteSpaceChat: true })).toBe(true);
    expect(shouldSendPushForMemberSettings("mention", { muteSpace: false, muteSpaceChat: true })).toBe(false);
  });

  test("busy presence allows attending event reminders and friends' DMs only", async () => {
    const presenceStore = new MemoryPresenceStore();
    await presenceStore.set(spaceId, userId, { state: "busy", connectedAt: 1_800_000_000_000 });
    const busy = await presenceStore.get(spaceId, userId);
    expect(shouldSendPushForPresence("mention", busy, false)).toBe(false);
    expect(shouldSendPushForPresence("meetup_starting", busy, false)).toBe(true);
    expect(shouldSendPushForPresence("chat_dm", busy, true)).toBe(true);
    expect(shouldSendPushForPresence("chat_dm", busy, false)).toBe(false);
    await presenceStore.set(spaceId, userId, { state: "online", connectedAt: 1_800_000_000_000 });
    const online = await presenceStore.get(spaceId, userId);
    expect(shouldSendPushForPresence("mention", online, false)).toBe(true);
  });

  test("uses the web display text and target path in the push payload", () => {
    const payload = notificationPushPayload(
      notificationEvent("mention", { channel: "zone", spaceId, chatMessageId }),
    );
    expect(payload).toEqual({
      title: "Xóm",
      body: "Bạn được nhắc tên trong chat phòng",
      url: `/s/${spaceId}?chatMessageId=${chatMessageId}`,
      pushDeliveryId: notificationId,
      kind: "mention",
      data: { channel: "zone", spaceId, chatMessageId },
    });
    expect(notificationPushPayload(notificationEvent("knock"), "An")).toMatchObject({
      body: "An xin vào phòng",
    });
    expect(notificationPushPayload(notificationEvent("meetup_starting"))).toMatchObject({
      body: "Sự kiện sắp bắt đầu",
    });
    const reminder = notificationEvent("meetup_starting", {
      spaceId,
      title: "Workshop Git",
      meetupId: notificationId,
      zoneId: "01a250b9-29a1-7614-b563-86c6d84afca5",
      zoneName: "Sân khấu",
    });
    reminder.data.data.startsAt = reminder.t + 10 * 60_000;
    expect(notificationPushPayload(reminder)).toMatchObject({
      body: "Workshop Git bắt đầu sau 10 phút · Sân khấu",
      url: `/s/${spaceId}?goToMeetup=${notificationId}&startsAt=${reminder.t + 10 * 60_000}`,
    });
    const recap = { spaceId, sourceKind: "gathering", sourceId: notificationId, title: "Workshop Git" };
    expect(notificationPushPayload(notificationEvent("recap_ready", recap))).toMatchObject({
      body: "Bản tóm tắt “Workshop Git” đã sẵn sàng",
      url: `/home?recap=gathering%3A${notificationId}`,
    });
    const focusCheck = FocusCheck.parse({
      type: "focus:check",
      focusSessionId,
      checkId,
      deadline: 1_800_000_600_000,
      t: 1_800_000_000_000,
    });
    const focusPayload = notificationPushPayload(
      notificationEvent("focus_check", {
        focusSessionId: focusCheck.focusSessionId,
        checkId: focusCheck.checkId,
      }),
    );
    expect(focusPayload).toMatchObject({
      kind: "focus_check",
      data: { focusSessionId, checkId },
      body: "Đã đến lúc xác nhận phiên tập trung",
    });
    expect(notificationPushPayload(notificationEvent("focus_check", { checkId: undefined }))).toBeNull();

    const pushOnlyPayload = notificationPushPayload(
      pushRequestedEvent("mention", { channel: "space", spaceId, chatMessageId }),
    );
    expect(pushOnlyPayload).toMatchObject({
      pushDeliveryId: `mention:${chatMessageId}:${userId}`,
      kind: "mention",
      data: { channel: "space", spaceId, chatMessageId },
    });
  });

  test("logs 404 and 410 with the subscription id and continues after failed sends", async () => {
    const notifier = new FakeNotifier();
    notifier.responses.push(410, 404);
    const logs = logger();
    const deleted: string[] = [];
    const subscriptions = [410, 404].map((_, index) => ({
      id: `subscription-${index}`,
      endpoint: `https://fcm.googleapis.com/${index}`,
      keys: { p256dh: "p256dh", auth: "auth" },
    }));

    await expect(
      sendPushToSubscriptions(
        notifier,
        logs.value,
        subscriptions,
        notificationPushPayload(notificationEvent("mention"))!,
        async (subscriptionId) => void deleted.push(subscriptionId),
      ),
    ).resolves.toBeUndefined();

    expect(notifier.sent).toHaveLength(2);
    expect(notifier.sent[0]?.subscription).toEqual({
      endpoint: "https://fcm.googleapis.com/0",
      keys: { p256dh: "p256dh", auth: "auth" },
    });
    expect(logs.warnings).toHaveLength(2);
    expect(logs.warnings[0]?.extra).toEqual({ subscriptionId: "subscription-0", statusCode: 410 });
    expect(logs.warnings[1]?.extra).toEqual({ subscriptionId: "subscription-1", statusCode: 404 });
    expect(deleted).toEqual(["subscription-0", "subscription-1"]);
  });

  test("never sends to a stored endpoint that is not a push service", async () => {
    const notifier = new FakeNotifier();
    const logs = logger();
    await sendPushToSubscriptions(
      notifier,
      logs.value,
      [
        { id: "internal", endpoint: "https://169.254.169.254/latest", keys: { p256dh: "p", auth: "a" } },
        { id: "valid", endpoint: "https://fcm.googleapis.com/fcm/send/ok", keys: { p256dh: "p", auth: "a" } },
      ],
      notificationPushPayload(notificationEvent("mention"))!,
      async () => {},
    );
    expect(notifier.sent.map((entry) => entry.subscription.endpoint)).toEqual([
      "https://fcm.googleapis.com/fcm/send/ok",
    ]);
    expect(logs.warnings[0]?.extra).toEqual({ subscriptionId: "internal" });
  });

  test("does not throw for unsuccessful statuses, rejected requests, or expired-row cleanup failures", async () => {
    const notifier = new FakeNotifier();
    notifier.responses.push(503, 410);
    notifier.failures.push(new Error("network error"));
    const logs = logger();
    const cleanupAttempts: string[] = [];
    const subscriptions = [0, 1, 2].map((index) => ({
      id: `subscription-${index}`,
      endpoint: `https://fcm.googleapis.com/${index}`,
      keys: { p256dh: "p256dh", auth: "auth" },
    }));

    await expect(
      sendPushToSubscriptions(
        notifier,
        logs.value,
        subscriptions,
        notificationPushPayload(notificationEvent("mention"))!,
        async () => {
          cleanupAttempts.push("expired");
          throw new Error("database unavailable");
        },
      ),
    ).resolves.toBeUndefined();

    expect(notifier.sent).toHaveLength(3);
    expect(logs.warnings).toHaveLength(4);
    expect(cleanupAttempts).toEqual(["expired"]);
  });

  test("redelivery may send again with the same notification id so the browser can collapse it", async () => {
    const notifier = new FakeNotifier();
    const logs = logger();
    const payload = notificationPushPayload(notificationEvent("chat_dm", { senderId: "other-user" }));
    const subscriptions = [
      {
        id: "subscription-1",
        endpoint: "https://fcm.googleapis.com/1",
        keys: { p256dh: "p256dh", auth: "auth" },
      },
    ];

    if (!payload) throw new Error("Expected a push payload");
    await sendPushToSubscriptions(notifier, logs.value, subscriptions, payload, async () => {});
    await sendPushToSubscriptions(notifier, logs.value, subscriptions, payload, async () => {});

    expect(notifier.sent).toHaveLength(2);
    expect(notifier.sent.map((send) => send.payload.pushDeliveryId)).toEqual([
      notificationId,
      notificationId,
    ]);
  });

  test("push-only redelivery keeps the same browser notification id", async () => {
    const notifier = new FakeNotifier();
    const logs = logger();
    const payload = notificationPushPayload(
      pushRequestedEvent("mention", { channel: "space", spaceId, chatMessageId }),
    );
    const subscriptions = [
      {
        id: "subscription-1",
        endpoint: "https://fcm.googleapis.com/1",
        keys: { p256dh: "p256dh", auth: "auth" },
      },
    ];

    if (!payload) throw new Error("Expected a push payload");
    await sendPushToSubscriptions(notifier, logs.value, subscriptions, payload, async () => {});
    await sendPushToSubscriptions(notifier, logs.value, subscriptions, payload, async () => {});

    expect(notifier.sent.map((send) => send.payload.pushDeliveryId)).toEqual([
      `mention:${chatMessageId}:${userId}`,
      `mention:${chatMessageId}:${userId}`,
    ]);
  });
});

import { afterEach, describe, expect, test } from "bun:test";

const deleted: string[] = [];
const removeOnServer = async (endpoint: string) => {
  deleted.push(endpoint);
};

import { releasePushSubscription } from "#src/lib/push/release-push-subscription.ts";

const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");

function stubNavigator(subscription: unknown) {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      serviceWorker: {
        getRegistration: async () => ({ pushManager: { getSubscription: async () => subscription } }),
      },
    },
  });
}

afterEach(() => {
  deleted.length = 0;
  if (original) Object.defineProperty(globalThis, "navigator", original);
});

describe("releasePushSubscription", () => {
  test("deletes the subscription on the server and unsubscribes the browser", async () => {
    let unsubscribed = false;
    stubNavigator({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc",
      unsubscribe: async () => {
        unsubscribed = true;
        return true;
      },
    });
    await releasePushSubscription(removeOnServer);
    expect(deleted).toEqual(["https://fcm.googleapis.com/fcm/send/abc"]);
    expect(unsubscribed).toBe(true);
  });

  test("does nothing when the browser has no subscription", async () => {
    stubNavigator(null);
    await releasePushSubscription(removeOnServer);
    expect(deleted).toEqual([]);
  });
});

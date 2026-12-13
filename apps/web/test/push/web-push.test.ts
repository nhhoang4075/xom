import { describe, expect, test } from "bun:test";
import {
  pushNeedsSubscription,
  vapidPublicKeyBytes,
  webPushStatus,
  webPushSupport,
} from "#src/lib/push/web-push.ts";

describe("Web Push helpers", () => {
  test("converts a URL-safe VAPID public key to bytes", () => {
    expect(Array.from(vapidPublicKeyBytes("AQIDBA"))).toEqual([1, 2, 3, 4]);
    expect(Array.from(vapidPublicKeyBytes("-_8"))).toEqual([251, 255]);
  });

  test("reports missing browser capabilities before key configuration", () => {
    expect(
      webPushSupport({
        serviceWorker: false,
        pushManager: true,
        notification: true,
        publicKey: "",
      }),
    ).toBe("unsupported");
  });

  test("reports an empty VAPID key as unavailable", () => {
    expect(
      webPushSupport({
        serviceWorker: true,
        pushManager: true,
        notification: true,
        publicKey: "  ",
      }),
    ).toBe("missing-key");
  });

  test("reports Web Push as available when capabilities and the key are present", () => {
    expect(
      webPushSupport({
        serviceWorker: true,
        pushManager: true,
        notification: true,
        publicKey: "public-key",
      }),
    ).toBe("available");
  });

  test("maps notification permission and subscription to the browser state", () => {
    expect(webPushStatus({ support: "available", permission: "denied", hasSubscription: false })).toBe(
      "permission-denied",
    );
    expect(webPushStatus({ support: "available", permission: "granted", hasSubscription: true })).toBe(
      "subscribed",
    );
    expect(webPushStatus({ support: "available", permission: "default", hasSubscription: false })).toBe(
      "not-subscribed",
    );
  });

  test("asks this browser to subscribe only when a push kind is on and it is not subscribed", () => {
    expect(pushNeedsSubscription({ status: "not-subscribed", anyPushKindOn: true })).toBe(true);
    expect(pushNeedsSubscription({ status: "not-subscribed", anyPushKindOn: false })).toBe(false);
    expect(pushNeedsSubscription({ status: "subscribed", anyPushKindOn: true })).toBe(false);
    expect(pushNeedsSubscription({ status: "permission-denied", anyPushKindOn: true })).toBe(false);
    expect(pushNeedsSubscription({ status: "checking", anyPushKindOn: true })).toBe(false);
    expect(pushNeedsSubscription({ status: "unsupported", anyPushKindOn: true })).toBe(false);
  });
});

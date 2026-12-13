"use client";

import type { PushSubscriptionRequest } from "@xom/protocol";
import { useCallback, useEffect, useState } from "react";
import { API_URL } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";
import {
  vapidPublicKeyBytes,
  type WebPushStatus,
  type WebPushSupport,
  webPushStatus,
  webPushSupport,
} from "#src/lib/push/web-push.ts";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

function browserSupport(): WebPushSupport {
  if (typeof window === "undefined" || typeof navigator === "undefined") return "unsupported";
  return webPushSupport({
    serviceWorker: "serviceWorker" in navigator,
    pushManager: "PushManager" in window,
    notification: "Notification" in window,
    publicKey: VAPID_PUBLIC_KEY,
  });
}

function currentStatus(support: WebPushSupport, hasSubscription: boolean): WebPushStatus {
  return webPushStatus({
    support,
    permission: typeof Notification === "undefined" ? "default" : Notification.permission,
    hasSubscription,
  });
}

function registrationUrl(): string {
  const url = new URL("/sw.js", window.location.origin);
  url.searchParams.set("apiUrl", API_URL);
  return `${url.pathname}${url.search}`;
}

function subscriptionRequest(subscription: PushSubscription): PushSubscriptionRequest {
  const keys = subscription.toJSON().keys;
  if (!keys?.p256dh || !keys.auth) throw new Error("Không thể đọc thông tin đăng ký thông báo.");
  return {
    endpoint: subscription.endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
  };
}

export function useWebPush() {
  const [status, setStatus] = useState<WebPushStatus | "checking">("checking");

  useEffect(() => {
    let active = true;
    const support = browserSupport();
    if (support !== "available") {
      setStatus(support);
      return () => {
        active = false;
      };
    }

    void navigator.serviceWorker
      .getRegistration()
      .then((registration) => registration?.pushManager.getSubscription() ?? null)
      .then((subscription) => {
        if (active) setStatus(currentStatus(support, subscription !== null));
      })
      .catch(() => {
        if (active) setStatus(currentStatus(support, false));
      });

    return () => {
      active = false;
    };
  }, []);

  const subscribe = useCallback(async () => {
    const support = browserSupport();
    if (support !== "available") {
      setStatus(support);
      throw new Error(
        support === "unsupported"
          ? "Trình duyệt này không hỗ trợ thông báo."
          : "Thông báo trên trình duyệt chưa được cấu hình.",
      );
    }

    const permissionRequest =
      Notification.permission === "default"
        ? Notification.requestPermission()
        : Promise.resolve(Notification.permission);
    const permission = await permissionRequest;
    if (permission !== "granted") {
      setStatus("permission-denied");
      throw new Error("Hãy cho phép thông báo trong cài đặt của trình duyệt.");
    }

    const registration = await navigator.serviceWorker.register(registrationUrl(), { scope: "/" });
    const readyRegistration = await navigator.serviceWorker.ready;
    const activeRegistration = readyRegistration ?? registration;
    const existingSubscription = await activeRegistration.pushManager.getSubscription();
    const subscription =
      existingSubscription ??
      (await activeRegistration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: vapidPublicKeyBytes(VAPID_PUBLIC_KEY),
      }));

    try {
      await api.registerPushSubscription(subscriptionRequest(subscription));
    } catch (error) {
      if (!existingSubscription) {
        await subscription.unsubscribe().catch(() => false);
        try {
          await api.deletePushSubscription(subscription.endpoint);
        } catch {}
      }
      setStatus(currentStatus(support, existingSubscription !== null));
      throw error;
    }

    setStatus("subscribed");
  }, []);

  const unsubscribe = useCallback(async () => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) {
      await api.deletePushSubscription(subscription.endpoint);
      await subscription.unsubscribe();
    }
    const support = browserSupport();
    setStatus(currentStatus(support, false));
  }, []);

  return { status, subscribe, unsubscribe };
}

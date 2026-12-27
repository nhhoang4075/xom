function notificationUrl(value) {
  try {
    const url = new URL(typeof value === "string" ? value : "/", self.location.origin);
    return url.origin === self.location.origin ? url.href : self.location.origin;
  } catch {
    return self.location.origin;
  }
}

function focusData(payload) {
  const data = payload.data && typeof payload.data === "object" ? payload.data : {};
  const focusSessionId = data.focusSessionId ?? payload.focusSessionId;
  const checkId = data.checkId ?? payload.checkId;
  if (payload.kind !== "focus_check" || typeof focusSessionId !== "string" || typeof checkId !== "string")
    return null;
  return { focusSessionId, checkId };
}

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {}
  if (!payload || typeof payload !== "object") payload = {};

  const pushDeliveryId = payload.pushDeliveryId;
  if (typeof pushDeliveryId !== "string" || typeof payload.title !== "string") return;

  const checkIn = focusData(payload);
  const canGoTo = payload.kind === "meetup_starting" && typeof payload.data?.zoneId === "string";
  const data = {
    url: notificationUrl(payload.url),
    pushDeliveryId,
    kind: payload.kind,
    ...(checkIn ?? {}),
  };
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: typeof payload.body === "string" ? payload.body : "",
      tag: pushDeliveryId,
      data,
      ...(checkIn ? { actions: [{ action: "confirm-focus", title: "Có" }] } : {}),
      ...(canGoTo ? { actions: [{ action: "go-to", title: "Đi tới" }] } : {}),
    }),
  );
});

async function confirmFocusCheck(data) {
  const configuredApiUrl = new URLSearchParams(self.location.search).get("apiUrl");
  if (!configuredApiUrl) return;

  let apiUrl;
  try {
    apiUrl = new URL(configuredApiUrl).toString().replace(/\/$/, "");
  } catch {
    return;
  }

  const authResponse = await fetch(`${apiUrl}/v1/auth/refresh`, {
    method: "POST",
    credentials: "include",
  });
  if (!authResponse.ok) return;

  const auth = await authResponse.json();
  if (typeof auth.accessToken !== "string") return;

  const response = await fetch(`${apiUrl}/v1/me/focus-confirmations`, {
    method: "POST",
    credentials: "omit",
    headers: {
      Authorization: `Bearer ${auth.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ focusSessionId: data.focusSessionId, checkId: data.checkId }),
  });
  return response.ok;
}

async function focusOrOpen(url, keepSamePage) {
  const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const xomClient = clients.find((client) => {
    try {
      return new URL(client.url).origin === self.location.origin;
    } catch {
      return false;
    }
  });
  const open = keepSamePage
    ? clients.find((client) => client.url.split("?")[0] === url.split("?")[0])
    : undefined;
  if (open) {
    await open.focus();
    return;
  }
  if (xomClient) {
    try {
      await xomClient.navigate(url);
      await xomClient.focus();
      return;
    } catch {}
  }
  await self.clients.openWindow(url);
}

self.addEventListener("notificationclick", (event) => {
  const data = event.notification.data ?? {};
  event.notification.close();
  event.waitUntil(
    (async () => {
      if (
        event.action === "confirm-focus" &&
        data.kind === "focus_check" &&
        typeof data.focusSessionId === "string" &&
        typeof data.checkId === "string"
      ) {
        try {
          if (await confirmFocusCheck(data)) return;
        } catch {}
      }
      await focusOrOpen(notificationUrl(data.url), data.kind === "focus_check");
    })(),
  );
});

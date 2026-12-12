import { afterEach, expect, test } from "bun:test";
import { accessTokens } from "#src/lib/api/client.ts";
import { api } from "#src/lib/api/endpoints.ts";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  accessTokens.clear();
});

test("notification API calls follow the existing REST contract", async () => {
  accessTokens.set({
    accessToken: "test-access-token",
    accessTokenExpiresAt: new Date(Date.now() + 600_000).toISOString(),
  });
  const calls: Array<{ url: string; init: RequestInit }> = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    if (String(url).includes("/notifications/unread-count"))
      return new Response(JSON.stringify({ unreadCount: 2 }), { status: 200 });
    if (init?.method === "POST") return new Response(null, { status: 204 });
    return new Response(JSON.stringify({ items: [], nextCursor: null }), { status: 200 });
  }) as typeof fetch;

  await api.listNotifications({ unreadOnly: true, cursor: "next-page", limit: 8 });
  expect(await api.unreadNotificationCount()).toEqual({ unreadCount: 2 });
  await api.markNotificationsRead({ notificationIds: ["0194ef12-9a6b-7b39-ae29-31e62581c26c"] });

  const listUrl = new URL(calls[0]?.url ?? "http://localhost");
  expect(listUrl.pathname).toBe("/v1/notifications");
  expect(listUrl.searchParams.get("unreadOnly")).toBe("true");
  expect(listUrl.searchParams.get("cursor")).toBe("next-page");
  expect(listUrl.searchParams.get("limit")).toBe("8");
  expect(new URL(calls[1]?.url ?? "http://localhost").pathname).toBe("/v1/notifications/unread-count");
  expect(calls[2]?.init.method).toBe("POST");
  expect(new URL(calls[2]?.url ?? "http://localhost").pathname).toBe("/v1/notifications/read");
  expect(JSON.parse(String(calls[2]?.init.body))).toEqual({
    notificationIds: ["0194ef12-9a6b-7b39-ae29-31e62581c26c"],
  });
});

import { expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ListOnlineFriendsResponse } from "@xom/protocol";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { ONLINE_FRIENDS_POLL_MS, OnlineFriends } from "#src/app/home/_components/online-friends.tsx";

const router = { push() {}, prefetch() {} } as never;

function render(items: ListOnlineFriendsResponse["items"]) {
  const client = new QueryClient();
  client.setQueryData(["online-friends", "me"], { items });
  return renderToStaticMarkup(
    <AppRouterContext value={router}>
      <QueryClientProvider client={client}>
        <OnlineFriends userId="me" />
      </QueryClientProvider>
    </AppRouterContext>,
  );
}

const friend = (userId: string, displayName: string, spaceName: string | null) => ({
  user: { userId, handle: userId, displayName, photoKey: null },
  spaceId: spaceName === null ? null : `space-of-${userId}`,
  spaceName,
});

test("a friend with a visible space links into it, a friend without one to their profile", () => {
  const html = render([friend("minh", "Minh", "Nhóm CTDL"), friend("vy", "Vy", null)]);
  expect(html).toContain('href="/s/space-of-minh"');
  expect(html).not.toContain('href="/u/minh"');
  expect(html).toContain("Đang ở Nhóm CTDL");
  expect(html).toContain('href="/u/vy"');
  expect(html.match(/Đang ở/g)).toHaveLength(1);
});

test("says so when no friend is online", () => {
  const html = render([]);
  expect(html).toContain("Chưa có bạn bè nào online");
  expect(html).not.toContain("Khám phá xóm");
});

test("refreshes within the 5 seconds of F-SOC-02", () => {
  expect(ONLINE_FRIENDS_POLL_MS).toBeLessThan(5000);
});

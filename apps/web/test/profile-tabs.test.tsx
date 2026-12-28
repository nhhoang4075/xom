import { expect, spyOn, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Window } from "happy-dom";
import { act } from "react";
import { ProfileTabs } from "#src/app/u/[handle]/_components/profile-tabs.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import * as photo from "#src/lib/photo.ts";
import * as auth from "#src/providers/auth.tsx";

const LOOK = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};

test("anonymous profile shows posts returned by the authorized endpoint", async () => {
  const browser = new Window({ url: "http://localhost:3000/u/fixture" });
  const globals: Record<string, unknown> = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    DocumentFragment: browser.DocumentFragment,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    Node: browser.Node,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: browser.ResizeObserver,
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
    cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const descriptors = new Map<string, PropertyDescriptor | undefined>();
  for (const [name, value] of Object.entries(globals)) {
    descriptors.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }
  const posts = spyOn(api, "userPosts").mockResolvedValue({
    items: [
      {
        postId: "post",
        kind: "text",
        author: { userId: "fixture", handle: "fixture", displayName: "Fixture", photoKey: null },
        spaceId: null,
        audience: "public",
        text: "Bài thử",
        photoKeys: ["posts/fixture/one.webp"],
        recapSource: null,
        participants: [],
        commentCount: 0,
        reactions: [],
        reactionSummary: { displayNames: [], total: 0 },
        createdAt: "2026-12-24T00:00:00.000Z",
        updatedAt: "2026-12-24T00:00:00.000Z",
      },
    ],
    nextCursor: null,
  });
  const viewer = spyOn(auth, "useAuth").mockReturnValue({
    me: null,
    setMe: () => undefined,
    logout: async () => undefined,
  });
  const loadPhoto = spyOn(photo, "fetchPostPhoto").mockReturnValue(new Promise<string>(() => undefined));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const container = browser.document.createElement("div");
  browser.document.body.append(container);
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(container as unknown as Element);
  const tick = () => new Promise((resolve) => setTimeout(resolve, 20));
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <ProfileTabs userId="fixture" me={null} look={LOOK} />
        </QueryClientProvider>,
      ),
    );
    await act(async () => {
      await tick();
    });
    expect(container.textContent).toContain("Bài thử");
    expect(loadPhoto.mock.calls[0]?.[0]).toBe("posts/fixture/one.webp");
  } finally {
    await act(async () => root.unmount());
    client.clear();
    posts.mockRestore();
    viewer.mockRestore();
    loadPhoto.mockRestore();
    browser.happyDOM.abort();
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});

import { expect, spyOn, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Window } from "happy-dom";
import { act } from "react";
import { ProfileTabs } from "#src/app/u/[handle]/_components/profile-tabs.tsx";
import { api } from "#src/lib/api/endpoints.ts";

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
        photoKeys: [],
        recapSource: null,
        commentCount: 0,
        reactions: [],
        createdAt: "2026-12-24T00:00:00.000Z",
        updatedAt: "2026-12-24T00:00:00.000Z",
      },
    ],
    nextCursor: null,
  });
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
          <ProfileTabs userId="fixture" me={null} />
        </QueryClientProvider>,
      ),
    );
    await act(async () => {
      await tick();
    });
    expect(container.textContent).toContain("Bài thử");
  } finally {
    await act(async () => root.unmount());
    client.clear();
    posts.mockRestore();
    browser.happyDOM.abort();
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});

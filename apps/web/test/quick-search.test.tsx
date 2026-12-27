import { expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Window } from "happy-dom";
import { act, useLayoutEffect } from "react";
import { api } from "#src/lib/api/endpoints.ts";

const radix = Bun.resolveSync("radix-ui", Bun.resolveSync("@xom/ui", import.meta.dir));
for (const user of ["@radix-ui/react-portal", "@radix-ui/react-presence"]) {
  const layoutEffect = Bun.resolveSync("@radix-ui/react-use-layout-effect", Bun.resolveSync(user, radix));
  mock.module(layoutEffect, () => ({ useLayoutEffect }));
}

test("Ctrl K opens the search and the results link to the profile and the xóm", async () => {
  const browser = new Window({ url: "http://localhost" });
  const globals: Record<string, unknown> = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    HTMLInputElement: browser.HTMLInputElement,
    Element: browser.Element,
    Node: browser.Node,
    NodeFilter: browser.NodeFilter,
    CustomEvent: browser.CustomEvent,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: browser.ResizeObserver,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
    cancelAnimationFrame: browser.cancelAnimationFrame.bind(browser),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const original = api.search;
  const asked: string[] = [];
  api.search = async (q) => {
    asked.push(q);
    return {
      items: [
        { kind: "user", user: { userId: "u1", handle: "lan", displayName: "Lan", photoKey: null } },
        { kind: "space", spaceId: "s1", name: "Xóm Lan", slug: null, memberCount: 3 },
      ],
    };
  };
  const client = new QueryClient();
  const { createRoot } = await import("react-dom/client");
  const { QuickSearch } = await import("#src/components/quick-search.tsx");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  const field = () => browser.document.querySelector("input");
  try {
    await act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <QuickSearch />
        </QueryClientProvider>,
      ),
    );
    expect(field()).toBeNull();
    await act(async () => {
      browser.dispatchEvent(new browser.KeyboardEvent("keydown", { key: "k", ctrlKey: true }));
    });
    const input = field() as unknown as HTMLInputElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(browser.HTMLInputElement.prototype, "value")?.set?.call(input, " lan ");
      input.dispatchEvent(new browser.Event("input", { bubbles: true }) as unknown as Event);
    });
    await act(async () => Bun.sleep(500));
    expect(asked).toEqual(["lan"]);
    await act(async () => Bun.sleep(50));
    const links = [...browser.document.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(links).toEqual(["/u/lan", "/s/s1"]);
    const clear = browser.document.querySelector('button[aria-label="Xóa từ khóa"]');
    expect(clear).not.toBeNull();
    await act(async () => (clear as unknown as HTMLElement | null)?.click());
    expect(field()?.value).toBe("");
    expect(browser.document.activeElement === field()).toBe(true);
  } finally {
    await act(async () => root.unmount());
    api.search = original;
    client.clear();
    await browser.happyDOM.abort();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

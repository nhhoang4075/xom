import { afterEach, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { act, Profiler } from "react";
import { QueryProvider } from "#src/providers/query.tsx";
import { ToastProvider } from "#src/providers/toast.tsx";

const memberSettings = {
  version: 1,
  revision: 0,
  muteSpace: false,
  muteSpaceChat: false,
  pinned: false,
  updatedAt: "2026-10-22T00:00:00.000Z",
};

const space = {
  spaceId: "space-render-test",
  name: "Xóm kiểm thử",
  memberCount: 1,
};

const originalDescriptors = new Map<string, PropertyDescriptor | undefined>();
let originalFetch: typeof fetch | undefined;
let browser: Window | undefined;

afterEach(async () => {
  browser?.happyDOM.abort();
  browser = undefined;
  if (originalFetch) globalThis.fetch = originalFetch;
  originalFetch = undefined;
  for (const [name, descriptor] of originalDescriptors) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
  originalDescriptors.clear();
});

test("SpaceSection does not loop when member settings load", async () => {
  browser = new Window({ url: "http://localhost:3000" });
  const globals: Record<string, unknown> = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    HTMLFormElement: browser.HTMLFormElement,
    Node: browser.Node,
    MutationObserver: browser.MutationObserver,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [name, value] of Object.entries(globals)) {
    originalDescriptors.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  }

  originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/me/spaces")) {
      return Response.json({ items: [{ space, memberSettings }] });
    }
    if (url.pathname.endsWith("/members/me/settings")) {
      return Response.json(memberSettings);
    }
    return Response.json({ error: { code: "not_found", message: "Not found" } }, { status: 404 });
  }) as typeof fetch;

  const [{ createRoot }, { SpaceSection }] = await Promise.all([
    import("react-dom/client"),
    import("../src/app/settings/_components/space-section.tsx"),
  ]);
  const container = browser.document.createElement("div");
  browser.document.body.append(container);
  const root = createRoot(container as unknown as Element);
  let commits = 0;

  try {
    await act(async () => {
      root.render(
        <QueryProvider>
          <ToastProvider>
            <Profiler id="space-section" onRender={() => commits++}>
              <SpaceSection />
            </Profiler>
          </ToastProvider>
        </QueryProvider>,
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(container.textContent).toContain("Xóm kiểm thử");
    expect(commits).toBeLessThan(20);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

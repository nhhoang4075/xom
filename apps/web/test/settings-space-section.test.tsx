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
            <Profiler
              id="space-section"
              onRender={() => {
                commits++;
                if (commits >= 20) throw new Error("SpaceSection exceeded 19 React commits");
              }}
            >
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

test("SpaceSection shows the server message when the pin limit is reached", async () => {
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

  const items = Array.from({ length: 6 }, (_, index) => ({
    space: { ...space, spaceId: `space-pin-${index}`, name: `Xóm ${index + 1}` },
    memberSettings: { ...memberSettings, pinned: index < 5 },
  }));
  originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/me/spaces")) return Response.json({ items });
    if (url.pathname.endsWith("/members/me/settings") && init?.method === "PATCH") {
      return Response.json(
        { error: { code: "validation_failed", message: "Chỉ ghim được tối đa 5 xóm." } },
        { status: 400 },
      );
    }
    if (url.pathname.endsWith("/members/me/settings")) {
      const spaceId = url.pathname.split("/")[3];
      const item = items.find((entry) => entry.space.spaceId === spaceId);
      return Response.json(item?.memberSettings ?? memberSettings);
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

  try {
    await act(async () => {
      root.render(
        <QueryProvider>
          <ToastProvider>
            <SpaceSection />
          </ToastProvider>
        </QueryProvider>,
      );
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    const pinSwitches = Array.from(container.querySelectorAll("label"))
      .filter((label) => label.textContent?.startsWith("Ghim lên đầu"))
      .map((label) => browser?.document.getElementById(label.htmlFor));
    const sixthPinSwitch = pinSwitches[5] as unknown as HTMLElement | null | undefined;
    if (!sixthPinSwitch) throw new Error("the sixth pin switch is missing");

    await act(async () => {
      sixthPinSwitch.click();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(container.textContent).toContain("Chỉ ghim được tối đa 5 xóm.");
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

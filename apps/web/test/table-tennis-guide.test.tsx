import { expect, mock, test } from "bun:test";
import { Window } from "happy-dom";
import { act, useLayoutEffect } from "react";

const radix = Bun.resolveSync("radix-ui", Bun.resolveSync("@xom/ui", import.meta.dir));
for (const user of ["@radix-ui/react-portal", "@radix-ui/react-presence"]) {
  const layoutEffect = Bun.resolveSync("@radix-ui/react-use-layout-effect", Bun.resolveSync(user, radix));
  mock.module(layoutEffect, () => ({ useLayoutEffect }));
}

async function withBrowser(touch: boolean, run: (browser: Window) => Promise<void>) {
  const browser = new Window({ url: "http://localhost" });
  Object.defineProperty(browser, "matchMedia", {
    configurable: true,
    value: (query: string) => ({
      matches: touch && query === "(pointer: coarse)",
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }),
  });
  const globals: Record<string, unknown> = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    HTMLInputElement: browser.HTMLInputElement,
    Element: browser.Element,
    Node: browser.Node,
    NodeFilter: browser.NodeFilter,
    MutationObserver: browser.MutationObserver,
    CustomEvent: browser.CustomEvent,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    requestAnimationFrame: (draw: FrameRequestCallback) => setTimeout(() => draw(performance.now()), 16),
    cancelAnimationFrame: (id: number) => clearTimeout(id),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  try {
    await run(browser);
  } finally {
    browser.happyDOM.abort();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

const buttonByText = (browser: Window, text: string) =>
  [...browser.document.querySelectorAll("button")].find(
    (button) => button.textContent === text || button.getAttribute("aria-label") === text,
  );

test("the guide shows pointer controls, runs a local three-ball practice and only joins on request", async () => {
  await withBrowser(false, async (browser) => {
    const [{ createRoot }, { TableTennisGuide }] = await Promise.all([
      import("react-dom/client"),
      import("#src/app/s/[spaceId]/_components/table-tennis-guide.tsx"),
    ]);
    const container = browser.document.createElement("div");
    browser.document.body.append(container);
    const root = createRoot(container as unknown as Element);
    let plays = 0;
    let closes = 0;
    try {
      await act(async () =>
        root.render(
          <TableTennisGuide
            onClose={() => {
              closes += 1;
            }}
            onPlay={() => {
              plays += 1;
            }}
          />,
        ),
      );
      const text = () => browser.document.body.textContent ?? "";
      expect(text()).toContain("Cách chơi bóng bàn");
      expect(text()).toContain("Di chuyển vợt");
      expect([...browser.document.querySelectorAll("kbd")].map((key) => key.textContent)).toContain("Space");
      expect(browser.document.querySelector("[aria-label='Vuốt nhanh lên']")).toBeNull();
      expect(browser.document.querySelector("input[type=range]")).toBeNull();

      await act(async () => buttonByText(browser, "Luyện tập")?.click());
      const status = () => browser.document.querySelector("[role=status]")?.textContent;
      expect(status()).toBe("Bóng 1/3");
      const input = browser.document.querySelector("input");
      if (!input) throw new Error("Practice paddle control missing");
      expect(input.disabled).toBe(false);
      expect(browser.document.querySelector("[data-side=opponent]")).not.toBeNull();

      await act(async () => {
        input.dispatchEvent(
          new browser.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }),
        );
      });
      const target = browser.document.querySelector("[data-target]") as unknown as {
        style: CSSStyleDeclaration;
      };
      expect(Number.parseFloat(target.style.getPropertyValue("--x"))).toBeCloseTo(44);
      await act(async () => {
        input.dispatchEvent(
          new browser.KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }),
        );
      });
      expect(browser.document.querySelector("[data-side=self][data-swung]")).not.toBeNull();

      await act(async () => Bun.sleep(1_400));
      expect(browser.document.querySelector("[data-shot=normal]")).not.toBeNull();
      expect(status()).toBe("");
      expect(plays).toBe(0);

      await act(async () => buttonByText(browser, "Vào chơi")?.click());
      expect(plays).toBe(1);
      expect(closes).toBe(0);
    } finally {
      await act(async () => root.unmount());
    }
  });
});

test("on touch the guide explains flicks and opened from the table it offers no join", async () => {
  await withBrowser(true, async (browser) => {
    const [{ createRoot }, { TableTennisGuide }] = await Promise.all([
      import("react-dom/client"),
      import("#src/app/s/[spaceId]/_components/table-tennis-guide.tsx"),
    ]);
    const container = browser.document.createElement("div");
    browser.document.body.append(container);
    const root = createRoot(container as unknown as Element);
    let closes = 0;
    try {
      await act(async () =>
        root.render(
          <TableTennisGuide
            onClose={() => {
              closes += 1;
            }}
          />,
        ),
      );
      const text = browser.document.body.textContent ?? "";
      expect(text).toContain("Di chuyển vợt");
      expect(browser.document.querySelector("[aria-label='Vuốt nhanh lên']")).not.toBeNull();
      expect(browser.document.querySelector("kbd")).toBeNull();
      expect(buttonByText(browser, "Vào chơi")).toBeUndefined();
      await act(async () =>
        [...browser.document.querySelectorAll("button")]
          .find((button) => button.getAttribute("aria-label") === "Đóng")
          ?.click(),
      );
      expect(closes).toBe(1);
    } finally {
      await act(async () => root.unmount());
    }
  });
});

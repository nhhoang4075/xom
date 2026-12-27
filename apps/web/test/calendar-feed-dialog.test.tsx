import { expect, mock, test } from "bun:test";
import { Window } from "happy-dom";
import { act, useLayoutEffect } from "react";
import { api } from "#src/lib/api/endpoints.ts";

const radix = Bun.resolveSync("radix-ui", Bun.resolveSync("@xom/ui", import.meta.dir));
for (const user of ["@radix-ui/react-portal", "@radix-ui/react-presence"]) {
  const layoutEffect = Bun.resolveSync("@radix-ui/react-use-layout-effect", Bun.resolveSync(user, radix));
  mock.module(layoutEffect, () => ({ useLayoutEffect }));
}

test("the .ics dialog shows the link and replaces it only after confirming", async () => {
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
  const original = { get: api.getCalendarFeed, rotate: api.rotateCalendarFeed };
  let rotations = 0;
  api.getCalendarFeed = async () => ({ url: "https://api.xom.app/v1/calendar-feeds/old" });
  api.rotateCalendarFeed = async () => {
    rotations++;
    return { url: "https://api.xom.app/v1/calendar-feeds/new" };
  };
  const { createRoot } = await import("react-dom/client");
  const { CalendarFeedDialog } = await import(
    "#src/app/s/[spaceId]/_components/calendar/calendar-feed-dialog.tsx"
  );
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  const link = () => browser.document.querySelector("input")?.value;
  const press = async (label: string) => {
    const button = [...browser.document.querySelectorAll("button")]
      .filter((candidate) => candidate.textContent.trim() === label)
      .at(-1);
    await act(async () => button?.click());
  };
  try {
    await act(async () => root.render(<CalendarFeedDialog open onOpenChange={() => {}} />));
    expect(link()).toBe("https://api.xom.app/v1/calendar-feeds/old");
    await press("Đổi liên kết");
    expect(rotations).toBe(0);
    await press("Đổi liên kết");
    expect(rotations).toBe(1);
    expect(link()).toBe("https://api.xom.app/v1/calendar-feeds/new");
  } finally {
    await act(async () => root.unmount());
    api.getCalendarFeed = original.get;
    api.rotateCalendarFeed = original.rotate;
    browser.happyDOM.abort();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

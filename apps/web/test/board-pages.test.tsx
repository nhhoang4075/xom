import { expect, mock, test } from "bun:test";
import type { BoardPage } from "@xom/protocol";
import { Window } from "happy-dom";
import { act, type ReactNode, useLayoutEffect } from "react";

const radix = Bun.resolveSync("radix-ui", Bun.resolveSync("@xom/ui", import.meta.dir));
for (const user of ["@radix-ui/react-portal", "@radix-ui/react-presence"]) {
  const layoutEffect = Bun.resolveSync("@radix-ui/react-use-layout-effect", Bun.resolveSync(user, radix));
  mock.module(layoutEffect, () => ({ useLayoutEffect }));
}

async function mount() {
  const browser = new Window({ url: "http://localhost:3000" });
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
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const { createRoot } = await import("react-dom/client");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = async (view: ReactNode) => {
    await act(async () => root.render(view));
  };
  const click = async (selector: string) => {
    const btn = document.querySelector<HTMLElement>(selector);
    if (!btn) throw new Error(`Missing ${selector} in ${document.body.textContent}`);
    await act(async () => btn.click());
  };
  const close = async () => {
    await act(async () => root.unmount());
    browser.happyDOM.abort();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  };
  return { render, click, close };
}

function page(name: string, shownOn: BoardPage["shownOn"], inUse = false): BoardPage {
  const at = new Date(0).toISOString();
  return { id: Bun.randomUUIDv7(), name, shownOn, inUse, createdAt: at, updatedAt: at } as BoardPage;
}

test("clicking a free page row shows it on this board", async () => {
  const dom = await mount();
  const { BoardPages } = await import("#src/app/s/[spaceId]/_components/board/board-pages.tsx");
  const elsewhere = page("Trang 2", { spaceItemId: "b", title: "Bảng trắng" });
  const busy = page("Trang 3", { spaceItemId: "c", title: "Bảng trắng" }, true);
  const show = mock(async () => true);
  const done = async () => true;
  await dom.render(
    <BoardPages
      itemId="a"
      pages={[elsewhere, busy]}
      current={null}
      readOnly={false}
      actions={{ create: done, rename: done, remove: done, duplicate: done, show }}
    />,
  );
  await dom.click('button[aria-haspopup="dialog"]');
  expect(document.body.textContent).toContain("Đang bận");
  expect(document.body.textContent).not.toContain("Bảng trắng");
  expect(document.querySelector('button[aria-label="Dùng Trang 3 ở bảng này"]')).toBeNull();
  await dom.click('button[aria-label="Dùng Trang 2 ở bảng này"]');
  expect(show).toHaveBeenCalledWith(elsewhere.id);
  await dom.close();
});

import { expect, test } from "bun:test";
import type { FileDto, ServerMessage } from "@xom/protocol";
import { Window } from "happy-dom";
import { act, useState } from "react";
import { CabinetPanel } from "#src/app/s/[spaceId]/_components/cabinet/cabinet-panel.tsx";
import { api } from "#src/lib/api/endpoints.ts";
import { shouldRefreshCabinet } from "#src/lib/world/cabinet-refresh.ts";

const file = (n: number): FileDto =>
  ({
    fileId: `file-${n}`,
    spaceId: "space",
    zoneId: null,
    folder: n === 2 ? "Second page" : null,
    name: `Document ${n}`,
    contentType: "application/pdf",
    sizeBytes: 10,
    source: "upload",
    uploader: { userId: "u", handle: "an", displayName: "An" },
    pinned: false,
    openCount: 0,
    thanksCount: 0,
    createdAt: "2026-12-27T09:00:00.000Z",
  }) as FileDto;

const thanks: ServerMessage = {
  type: "thanks:given",
  thanksId: "thanks",
  fromUserId: "sender",
  toUserId: "u",
  fileId: "file-2",
  t: 1,
};
const changed: ServerMessage = {
  type: "files:changed",
  fileId: "file-1",
  zoneId: null,
  change: "added",
  t: 2,
};

test("cabinet pages and pending pagination survive a document thanks event", async () => {
  const browser = new Window({ url: "http://localhost" });
  const globals: Record<string, unknown> = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
    Element: browser.Element,
    HTMLInputElement: browser.HTMLInputElement,
    HTMLFormElement: browser.HTMLFormElement,
    HTMLSelectElement: browser.HTMLSelectElement,
    HTMLOptionElement: browser.HTMLOptionElement,
    DocumentFragment: browser.DocumentFragment,
    Event: browser.Event,
    CustomEvent: browser.CustomEvent,
    FocusEvent: browser.FocusEvent,
    KeyboardEvent: browser.KeyboardEvent,
    MouseEvent: browser.MouseEvent,
    NodeFilter: browser.NodeFilter,
    Node: browser.Node,
    MutationObserver: browser.MutationObserver,
    ResizeObserver: browser.ResizeObserver,
    getComputedStyle: browser.getComputedStyle.bind(browser),
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  const originalList = api.listSpaceFiles;
  const originalQuota = api.fileQuota;
  const cursors: (string | undefined)[] = [];
  let releaseThird: (value: Awaited<ReturnType<typeof api.listSpaceFiles>>) => void = () => {};
  api.listSpaceFiles = async (_space, opts = {}) => {
    cursors.push(opts.cursor);
    if (opts.cursor === "two") return { items: [file(2)], nextCursor: "three" };
    if (opts.cursor === "three")
      return new Promise((resolve) => {
        releaseThird = resolve;
      });
    return { items: [file(1)], nextCursor: "two" };
  };
  api.fileQuota = async () => ({ usedBytes: 0, maxBytes: 100, shelfFileCount: null, shelfCapacity: null });
  let onMessage = (_msg: ServerMessage) => {};
  function Harness() {
    const [refreshKey, setRefreshKey] = useState(0);
    onMessage = (msg) => {
      if (shouldRefreshCabinet(msg)) setRefreshKey((n) => n + 1);
    };
    return <CabinetPanel spaceId="space" canUpload={false} visible refreshKey={refreshKey} />;
  }
  const { createRoot } = await import("react-dom/client");
  const host = browser.document.createElement("div");
  browser.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  const loadMore = () =>
    Array.from(host.querySelectorAll("button")).find((button) => button.textContent?.includes("Tải thêm"));
  try {
    await act(async () => root.render(<Harness />));
    await act(async () => loadMore()?.click());
    expect(host.textContent).toContain("Document 1");
    expect(host.textContent).toContain("Document 2");
    await act(async () => loadMore()?.click());
    expect(cursors).toEqual([undefined, "two", "three"]);
    await act(async () => onMessage(thanks));
    expect(cursors).toEqual([undefined, "two", "three"]);
    expect(host.textContent).toContain("Document 2");
    await act(async () => releaseThird({ items: [file(3)], nextCursor: null }));
    expect(host.textContent).toContain("Document 3");
    expect(loadMore()).toBeUndefined();
    await act(async () => onMessage({ ...changed, zoneId: "shelf" }));
    expect(cursors).toHaveLength(3);
    await act(async () => onMessage(changed));
    expect(cursors).toEqual([undefined, "two", "three", undefined]);
    expect(host.textContent).not.toContain("Document 2");
  } finally {
    await act(async () => root.unmount());
    api.listSpaceFiles = originalList;
    api.fileQuota = originalQuota;
    browser.happyDOM.abort();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

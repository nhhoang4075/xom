import { afterEach, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { act } from "react";
import { QueryProvider } from "#src/providers/query.tsx";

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

test("FocusBoard shows the totals, switches to weeks and asks only for the caller's stats", async () => {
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

  const requested: string[] = [];
  originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input) => {
    const url = new URL(String(input));
    if (!url.pathname.endsWith("/me/focus-stats")) return Response.json({}, { status: 401 });
    requested.push(url.pathname + url.search);
    return Response.json({
      todayMinutes: 75,
      weekMinutes: 120,
      daily: [
        { date: "2026-12-20", minutes: 30 },
        { date: "2026-12-21", minutes: 45 },
        { date: "2026-12-22", minutes: 75 },
      ],
    });
  }) as typeof fetch;

  const [{ createRoot }, { FocusBoard }] = await Promise.all([
    import("react-dom/client"),
    import("#src/app/settings/_components/focus-board.tsx"),
  ]);
  const container = browser.document.createElement("div");
  browser.document.body.append(container);
  const root = createRoot(container as unknown as Element);
  const rows = () =>
    Array.from(container.querySelectorAll("li button")).map((row) => row.getAttribute("aria-label"));

  try {
    await act(async () => {
      root.render(
        <QueryProvider>
          <FocusBoard />
        </QueryProvider>,
      );
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(Array.from(container.querySelectorAll("dd")).map((total) => total.textContent)).toEqual([
      "1 giờ 15 phút",
      "2 giờ",
    ]);
    expect(rows()).toEqual(["CN 20/12, 30 phút", "T2 21/12, 45 phút", "Hôm nay, 1 giờ 15 phút"]);
    const first = container.querySelector("li button") as unknown as HTMLElement | null;
    if (!first) throw new Error("missing day");
    expect(first.querySelector("span span")?.getAttribute("style")).toContain("40%");
    await act(async () => first.click());
    expect(first.getAttribute("aria-pressed")).toBe("true");

    const week = container.querySelector('input[value="week"]') as unknown as HTMLElement | null;
    if (!week) throw new Error("the week option is missing");
    await act(async () => week.click());
    expect(rows()).toEqual(["14/12 – 20/12, 30 phút", "Tuần này, 2 giờ"]);
    expect(requested).toEqual(["/v1/me/focus-stats?days=56"]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

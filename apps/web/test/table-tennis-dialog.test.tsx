import { expect, test } from "bun:test";
import type { TableTennisMatch } from "@xom/protocol";
import { Window } from "happy-dom";
import { act } from "react";

const match: TableTennisMatch = {
  matchId: "0198b000-0000-7000-8000-000000000001",
  tableKey: "pantry-table-tennis",
  phase: "playing",
  north: { userId: "0198b000-0000-7000-8000-000000000002", name: "An", x: 500, score: 3, ready: false },
  south: { userId: "0198b000-0000-7000-8000-000000000003", name: "Minh", x: 500, score: 2, ready: false },
  ball: { x: 500, y: 800 },
  serving: "north",
  winner: null,
  departed: null,
  deadline: null,
};

test("the table tennis dialog sends keyboard aim, shows results, and offers rematch and leave", async () => {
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

  const [{ createRoot }, { TableTennisDialog }] = await Promise.all([
    import("react-dom/client"),
    import("#src/app/s/[spaceId]/_components/table-tennis-dialog.tsx"),
  ]);
  const container = browser.document.createElement("div");
  browser.document.body.append(container);
  const root = createRoot(container as unknown as Element);
  const aim: number[] = [];
  const rematches: string[] = [];
  let leaves = 0;
  const render = (state: TableTennisMatch, connected = true) => (
    <TableTennisDialog
      match={state}
      userId={match.north?.userId ?? ""}
      connected={connected}
      onAim={(_, x) => {
        aim.push(x);
        return true;
      }}
      onLeave={() => {
        leaves += 1;
      }}
      onRematch={(id) => rematches.push(id)}
    />
  );
  try {
    await act(async () => root.render(render(match)));
    const input = browser.document.querySelector("input");
    expect(input?.type).toBe("range");
    if (!input) throw new Error("Paddle control missing");
    await act(async () => {
      input.dispatchEvent(
        new browser.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
    });
    await Bun.sleep(85);
    expect(aim).toContain(560);

    await act(async () => root.render(render(match, false)));
    expect(input.disabled).toBe(true);
    expect(browser.document.querySelector("[role=status]")?.textContent).toContain("Mất kết nối");

    await act(async () => root.render(render({ ...match, phase: "result", winner: "north" })));
    expect(browser.document.querySelector("[role=status]")?.textContent).toBe("Bạn thắng!");
    const buttons = [...browser.document.querySelectorAll("button")];
    await act(async () => {
      buttons.find((b) => b.textContent === "Chơi lại")?.click();
      buttons.find((b) => b.textContent === "Rời bàn")?.click();
    });
    expect(rematches).toEqual([match.matchId]);
    expect(leaves).toBe(1);
  } finally {
    await act(async () => root.unmount());
    browser.happyDOM.abort();
    for (const [key, descriptor] of Object.entries(previous)) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

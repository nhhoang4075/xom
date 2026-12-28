import { expect, mock, test } from "bun:test";
import type { ClientMessage, ServerMessage } from "@xom/protocol/realtime";
import { Window } from "happy-dom";
import { act, useLayoutEffect } from "react";
import type { ToastFn } from "#src/providers/toast.tsx";

const radix = Bun.resolveSync("radix-ui", Bun.resolveSync("@xom/ui", import.meta.dir));
for (const user of ["@radix-ui/react-portal", "@radix-ui/react-presence"]) {
  const layoutEffect = Bun.resolveSync("@radix-ui/react-use-layout-effect", Bun.resolveSync(user, radix));
  mock.module(layoutEffect, () => ({ useLayoutEffect }));
}

type SpectatorState = Extract<ServerMessage, { type: "table_tennis:spectator_state" }>;

const frame = (overrides: Partial<SpectatorState["match"]> = {}): SpectatorState => ({
  type: "table_tennis:spectator_state",
  match: {
    matchId: "0198b000-0000-7000-8000-000000000001",
    tableKey: "pantry-table-tennis",
    phase: "playing",
    north: { name: "An", x: 300, score: 4, swingSeq: 2 },
    south: { name: "Minh", x: 700, score: 5, swingSeq: 1 },
    ball: { x: 500, y: 800, z: 0, spin: 0 },
    rally: 4,
    lastShot: "normal",
    lastBounce: null,
    serving: "north",
    winner: null,
    departed: null,
    deadline: null,
    ...overrides,
  },
});

async function withBrowser(run: (browser: Window) => Promise<void>) {
  const browser = new Window({ url: "http://localhost" });
  const globals: Record<string, unknown> = {
    window: browser,
    document: browser.document,
    navigator: browser.navigator,
    HTMLElement: browser.HTMLElement,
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

test("a spectator sees both named paddles, resumes after reconnect and stops cleanly", async () => {
  await withBrowser(async (browser) => {
    const [{ createRoot }, { useTableTennisSpectator }, { TableTennisSpectatorDialog }] = await Promise.all([
      import("react-dom/client"),
      import("#src/app/s/[spaceId]/_components/use-table-tennis-spectator.ts"),
      import("#src/app/s/[spaceId]/_components/table-tennis-spectator-dialog.tsx"),
    ]);
    const sent: ClientMessage[] = [];
    const toasts: string[] = [];
    const toastFn = Object.assign(() => "", {
      info: (message: string) => {
        toasts.push(message);
        return "";
      },
      success: () => "",
      error: (message: string) => {
        toasts.push(message);
        return "";
      },
    }) as ToastFn;
    let closed = 0;
    let api: ReturnType<typeof useTableTennisSpectator> | null = null;
    let connected = true;

    function Harness() {
      const spectator = useTableTennisSpectator({
        send: (message) => {
          sent.push(message);
          return true;
        },
        toast: { current: toastFn },
        onClosed: () => {
          closed += 1;
        },
      });
      api = spectator;
      return spectator.view ? (
        <TableTennisSpectatorDialog
          match={spectator.view}
          motion={spectator.motion}
          connected={connected}
          cheers={[]}
          onCheer={() => {}}
          onClose={spectator.stop}
        />
      ) : null;
    }

    const container = browser.document.createElement("div");
    browser.document.body.append(container);
    const root = createRoot(container as unknown as Element);
    const spectator = () => {
      if (!api) throw new Error("Harness not mounted");
      return api;
    };
    try {
      await act(async () => root.render(<Harness />));
      await act(async () => spectator().watch("pantry-table-tennis"));
      expect(sent).toEqual([{ type: "table_tennis:watch", tableKey: "pantry-table-tennis" }]);

      await act(async () => {
        expect(spectator().handle(frame({ tableKey: "lobby-table-tennis" }))).toBe(true);
      });
      expect(browser.document.body.textContent).not.toContain("Xem bóng bàn");

      await act(async () => {
        spectator().handle(frame());
      });
      const text = () => browser.document.body.textContent ?? "";
      expect(text()).toContain("Xem bóng bàn");
      const names = [...browser.document.querySelectorAll("span[data-side]")].map((node) => node.textContent);
      expect(names.sort()).toEqual(["An", "Minh"]);
      expect(browser.document.querySelector("span[data-side=opponent]")?.textContent).toBe("An");
      expect(browser.document.querySelector("[data-target]")).toBeNull();
      expect(browser.document.querySelector("input[type=range]")).toBeNull();
      expect(browser.document.querySelector("[data-shot]")).not.toBeNull();

      connected = false;
      await act(async () => root.render(<Harness />));
      expect(browser.document.querySelector("[role=status]")?.textContent).toBe("Đang kết nối lại…");
      expect(browser.document.querySelector("[data-shot]")).toBeNull();
      connected = true;
      await act(async () => spectator().resume());
      expect(sent.at(-1)).toEqual({ type: "table_tennis:watch", tableKey: "pantry-table-tennis" });

      await act(async () => {
        spectator().handle(frame({ phase: "result", winner: "south" }));
      });
      expect(browser.document.querySelector("[role=status]")?.textContent).toBe("Minh thắng");

      await act(async () => {
        spectator().handle({ type: "table_tennis:watch_ended", tableKey: "pantry-table-tennis" });
      });
      expect(toasts).toEqual(["Trận đã kết thúc, Minh thắng"]);
      expect(closed).toBe(1);
      expect(text()).not.toContain("Xem bóng bàn");

      await act(async () => spectator().watch("pantry-table-tennis"));
      await act(async () => {
        spectator().handle(frame());
      });
      await act(async () =>
        [...browser.document.querySelectorAll("button")]
          .find((button) => button.getAttribute("aria-label") === "Đóng")
          ?.click(),
      );
      expect(sent.at(-1)).toEqual({ type: "table_tennis:unwatch", tableKey: "pantry-table-tennis" });
      expect(closed).toBe(2);
    } finally {
      await act(async () => root.unmount());
    }
  });
});

test("a refused watch explains why and clears the view", async () => {
  await withBrowser(async (browser) => {
    const [{ createRoot }, { useTableTennisSpectator }] = await Promise.all([
      import("react-dom/client"),
      import("#src/app/s/[spaceId]/_components/use-table-tennis-spectator.ts"),
    ]);
    const toasts: string[] = [];
    const toastFn = Object.assign(() => "", {
      info: (message: string) => {
        toasts.push(message);
        return "";
      },
      success: () => "",
      error: () => "",
    }) as ToastFn;
    let api: ReturnType<typeof useTableTennisSpectator> | null = null;
    function Harness() {
      api = useTableTennisSpectator({ send: () => true, toast: { current: toastFn }, onClosed: () => {} });
      return null;
    }
    const root = createRoot(browser.document.createElement("div") as unknown as Element);
    const spectator = () => {
      if (!api) throw new Error("Harness not mounted");
      return api;
    };
    try {
      await act(async () => root.render(<Harness />));
      const rejected = (code: "conflict" | "not_found" | "forbidden"): ServerMessage => ({
        type: "message:rejected",
        refType: "table_tennis:watch",
        code,
      });
      expect(spectator().handle(rejected("conflict"))).toBe(true);
      expect(toasts).toEqual([]);
      for (const code of ["conflict", "not_found", "forbidden"] as const) {
        await act(async () => spectator().watch("pantry-table-tennis"));
        await act(async () => {
          spectator().handle(rejected(code));
        });
        expect(spectator().watching.current).toBeNull();
      }
      expect(toasts).toEqual([
        "Bàn đã đủ 8 người xem",
        "Bàn này không có trận nào đang diễn ra",
        "Bạn không xem được trận này",
      ]);
      expect(
        spectator().handle({ type: "message:rejected", refType: "table_tennis:join", code: "conflict" }),
      ).toBe(false);
    } finally {
      await act(async () => root.unmount());
    }
  });
});

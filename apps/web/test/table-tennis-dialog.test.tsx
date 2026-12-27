import { expect, mock, test } from "bun:test";
import type { TableTennisMatch } from "@xom/protocol";
import { Window } from "happy-dom";
import { act, useLayoutEffect } from "react";

const radix = Bun.resolveSync("radix-ui", Bun.resolveSync("@xom/ui", import.meta.dir));
for (const user of ["@radix-ui/react-portal", "@radix-ui/react-presence"]) {
  const layoutEffect = Bun.resolveSync("@radix-ui/react-use-layout-effect", Bun.resolveSync(user, radix));
  mock.module(layoutEffect, () => ({ useLayoutEffect }));
}

const match: TableTennisMatch = {
  matchId: "0198b000-0000-7000-8000-000000000001",
  tableKey: "pantry-table-tennis",
  phase: "playing",
  north: {
    userId: "0198b000-0000-7000-8000-000000000002",
    name: "An",
    x: 500,
    score: 3,
    ready: false,
    swingSeq: 0,
  },
  south: {
    userId: "0198b000-0000-7000-8000-000000000003",
    name: "Minh",
    x: 500,
    score: 2,
    ready: false,
    swingSeq: 0,
  },
  ball: { x: 500, y: 800, z: 0, spin: 0 },
  rally: 0,
  lastShot: null,
  lastBounce: null,
  serving: "north",
  winner: null,
  departed: null,
  deadline: null,
};

test("the table tennis court accepts keyboard and touch input and offers rematch and leave", async () => {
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
    requestAnimationFrame: (draw: FrameRequestCallback) => setTimeout(() => draw(performance.now()), 16),
    cancelAnimationFrame: (id: number) => clearTimeout(id),
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = Object.fromEntries(
    Object.keys(globals).map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });

  const [{ createRoot }, { TableTennisDialog }, { TableTennisMotion }] = await Promise.all([
    import("react-dom/client"),
    import("#src/app/s/[spaceId]/_components/table-tennis-dialog.tsx"),
    import("#src/lib/world/table-tennis-track.ts"),
  ]);
  const container = browser.document.createElement("div");
  browser.document.body.append(container);
  const root = createRoot(container as unknown as Element);
  const aim: number[] = [];
  const swings: number[] = [];
  const rematches: string[] = [];
  let leaves = 0;
  const motion = new TableTennisMotion();
  const show = async (state: TableTennisMatch) => {
    motion.record(state, performance.now());
    await act(async () => {
      root.render(render(state));
      await Bun.sleep(250);
    });
  };
  const render = (state: TableTennisMatch, connected = true) => (
    <TableTennisDialog
      match={state}
      motion={motion}
      userId={match.north?.userId ?? ""}
      connected={connected}
      onAim={(_, x) => {
        aim.push(x);
        return true;
      }}
      onSwing={(_, spin) => {
        swings.push(spin);
        return true;
      }}
      onLeave={() => {
        leaves += 1;
      }}
      onRematch={(id) => rematches.push(id)}
    />
  );
  try {
    await show(match);
    const input = browser.document.querySelector("input");
    expect(input?.type).toBe("range");
    if (!input) throw new Error("Paddle control missing");
    await act(async () => {
      input.dispatchEvent(
        new browser.KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true, cancelable: true }),
      );
    });
    const targetLeft = (
      browser.document.querySelector("[data-target]") as unknown as { style: CSSStyleDeclaration }
    ).style.getPropertyValue("--x");
    expect(Number.parseFloat(targetLeft)).toBeCloseTo(56);
    expect(browser.document.querySelector("[data-side=self][data-swung]")).toBeNull();
    await Bun.sleep(85);
    expect(aim).toContain(560);
    expect(browser.document.querySelector("[role=status]")?.textContent?.trim()).toBe("");
    const swingButton = browser.document.querySelector("button[aria-label='Đập bóng']");
    expect(swingButton).not.toBeNull();
    expect(browser.document.querySelectorAll("[data-filled]").length).toBe(5);
    expect(browser.document.body.textContent).not.toContain("!");
    const rallyChip = () =>
      [...browser.document.querySelectorAll("span")].find((el) => /^x\d+$/.test(el.textContent ?? ""));
    expect(rallyChip()).toBeUndefined();

    await act(async () => {
      input.dispatchEvent(
        new browser.KeyboardEvent("keydown", { key: " ", bubbles: true, cancelable: true }),
      );
      input.dispatchEvent(
        new browser.KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true, cancelable: true }),
      );
      input.dispatchEvent(
        new browser.KeyboardEvent("keydown", { key: "w", bubbles: true, cancelable: true }),
      );
      input.dispatchEvent(new browser.KeyboardEvent("keyup", { key: "ArrowLeft", bubbles: true }));
      input.dispatchEvent(
        new browser.KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }),
      );
    });
    expect(swings).toEqual([0.6, -0.6, 0]);
    expect(browser.document.querySelector("[data-side=self][data-swung]")).not.toBeNull();
    await Bun.sleep(85);

    await act(async () => {
      input.dispatchEvent(
        new browser.KeyboardEvent("keydown", { key: "a", bubbles: true, cancelable: true }),
      );
    });
    await Bun.sleep(85);
    expect(aim.at(-1)).toBe(440);

    let captured = false;
    const [courtEl, railRow] = [...(input.parentElement?.children ?? [])];
    Object.defineProperty(courtEl, "getBoundingClientRect", { value: () => ({ left: 30, width: 250 }) });
    Object.defineProperty(railRow?.firstElementChild, "getBoundingClientRect", {
      value: () => ({ top: 10_000, left: 60, width: 190 }),
    });
    Object.defineProperties(input, {
      setPointerCapture: {
        value: () => {
          captured = true;
        },
      },
      hasPointerCapture: { value: () => captured },
    });
    await act(async () => {
      input.dispatchEvent(
        new browser.PointerEvent("pointerdown", {
          pointerId: 3,
          pointerType: "touch",
          isPrimary: true,
          clientX: 155,
          bubbles: true,
          cancelable: true,
        }),
      );
      input.dispatchEvent(
        new browser.PointerEvent("pointermove", {
          pointerId: 3,
          pointerType: "touch",
          isPrimary: true,
          clientX: 230,
          bubbles: true,
        }),
      );
    });
    expect(captured).toBe(true);
    await Bun.sleep(85);
    expect(aim.at(-1)).toBe(800);
    await act(async () => {
      input.dispatchEvent(
        new browser.PointerEvent("pointerup", { pointerId: 3, clientX: 230, bubbles: true }),
      );
    });

    const pointer = (type: string, clientX: number, clientY: number, timeStamp: number) => {
      const event = new browser.PointerEvent(type, {
        pointerId: 4,
        pointerType: "touch",
        isPrimary: true,
        clientX,
        clientY,
        bubbles: true,
        cancelable: true,
      });
      Object.defineProperty(event, "timeStamp", { value: timeStamp });
      input.dispatchEvent(event);
    };
    await act(async () => {
      pointer("pointerdown", 155, 300, 1000);
      pointer("pointermove", 195, 260, 1100);
      pointer("pointermove", 195, 200, 1150);
      pointer("pointerup", 195, 200, 1160);
      pointer("pointerdown", 155, 300, 2000);
      pointer("pointermove", 155, 250, 2400);
      pointer("pointerup", 155, 250, 2410);
      pointer("pointerdown", 155, 300, 3000);
      pointer("pointerup", 157, 301, 3100);
    });
    expect(swings).toEqual([0.6, -0.6, 0, 0.5]);
    await act(async () => {
      pointer("pointerdown", 155, 10_020, 5000);
      pointer("pointerup", 155, 10_020, 5500);
    });
    await Bun.sleep(85);
    expect(aim.at(-1)).toBe(500);

    const serving: TableTennisMatch = { ...match, phase: "serve", ball: { x: 500, y: 90, z: 0, spin: 0 } };
    await act(async () => root.render(render(serving)));
    await act(async () => {
      pointer("pointerdown", 155, 300, 4000);
      pointer("pointerup", 157, 301, 4100);
    });
    expect(swings.at(-1)).toBe(0);
    expect(swings).toHaveLength(5);

    const rallying: TableTennisMatch = {
      ...match,
      ball: { x: 400, y: 600, z: 160, spin: -0.8 },
      rally: 6,
      lastShot: "spin",
      lastBounce: { x: 300, y: 500, seq: 4 },
      south: match.south ? { ...match.south, swingSeq: 2 } : null,
    };
    await show(rallying);
    const doc = browser.document;
    expect(rallyChip()?.textContent).toBe("x6");
    const ball = doc.querySelector("[data-shot]") as unknown as { dataset: DOMStringMap };
    const drawn = (courtEl as unknown as { style: CSSStyleDeclaration }).style;
    expect(ball.dataset.shot).toBe("spin");
    expect(ball.dataset.spin).toBe("left");
    expect(drawn.getPropertyValue("--ball-lift")).toBe(`${(160 / 180) * 22}px`);
    expect(drawn.getPropertyValue("--shadow-scale")).toBe("0.55");
    expect(drawn.getPropertyValue("--ball-y")).toBe(`${((1600 - 600) / 1600) * 100}`);
    expect(doc.querySelector("span[style*='--x: 30'][style*='--y: 68.75']")).not.toBeNull();
    expect(doc.querySelector("[data-side=opponent][data-swung]")).not.toBeNull();
    expect(doc.querySelector("[data-side=self][data-swung]")).not.toBeNull();
    await show({ ...rallying, ball: { ...rallying.ball, y: 646 }, lastShot: "smash", rally: 2 });
    expect(doc.querySelector("[data-shot=smash]")).not.toBeNull();
    expect(rallyChip()).toBeUndefined();

    await act(async () => root.render(render(match, false)));
    expect(input.disabled).toBe(true);
    expect(browser.document.querySelector("[role=status]")?.textContent).toContain("Đang kết nối lại");

    await act(async () => root.render(render({ ...match, phase: "result", winner: "north" })));
    expect(browser.document.querySelector("[role=status]")?.textContent).toBe("Bạn thắng");
    const buttons = [...browser.document.querySelectorAll("button")];
    await act(async () => {
      buttons.find((b) => b.textContent === "Chơi lại")?.click();
      buttons.find((b) => b.getAttribute("aria-label") === "Rời bàn")?.click();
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

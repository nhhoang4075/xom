import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { act } from "react";
import type { Root } from "react-dom/client";
import { installDom } from "#test/dom.ts";

let restore: () => void;
let root: Root;

beforeEach(() => {
  restore = installDom();
});

afterEach(async () => {
  await act(async () => root.unmount());
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  restore();
});

const tick = () => act(() => new Promise((resolve) => setTimeout(resolve, 0)));

describe("popover", () => {
  test("opens from the trigger and closes with Esc", async () => {
    const { Popover } = await import("#src/popover/index.ts");
    const { createRoot } = await import("react-dom/client");
    const host = document.body.appendChild(document.createElement("div"));
    root = createRoot(host);
    await act(async () =>
      root.render(
        <Popover label="Thông báo" trigger={<button type="button">Chuông</button>}>
          <p>Nội dung</p>
        </Popover>,
      ),
    );
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    const trigger = document.querySelector("button") as HTMLButtonElement;
    await act(async () => trigger.click());
    await tick();
    expect(document.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toBe("Thông báo");
    expect(document.activeElement).toBe(document.querySelector('[role="dialog"]'));
    await act(async () => {
      document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await tick();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});

import { afterEach, expect, jest, test } from "bun:test";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { Skeleton } from "#src/skeleton/index.ts";
import { installDom } from "#test/dom.ts";

let restore: (() => void) | undefined;

afterEach(() => {
  jest.useRealTimers();
  restore?.();
});

test("a skeleton shows only after 300 ms", async () => {
  restore = installDom();
  jest.useFakeTimers();
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<Skeleton />));
  const block = host.querySelector(".xom-skeleton");

  await act(async () => jest.advanceTimersByTime(299));
  expect(block?.hasAttribute("data-visible")).toBe(false);
  await act(async () => jest.advanceTimersByTime(1));
  expect(block?.hasAttribute("data-visible")).toBe(true);
  await act(async () => root.unmount());
});

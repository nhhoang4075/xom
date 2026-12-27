import { describe, expect, test } from "bun:test";
import { ZoomState } from "#src/camera/zoom-state.ts";

describe("ZoomState", () => {
  test("starts at 1", () => {
    expect(new ZoomState().zoom()).toBe(1);
  });

  test("steps by preset and stops at the ends", () => {
    const state = new ZoomState();
    expect(state.step("out")).toBe(0.5);
    expect(state.step("out")).toBe(0.25);
    expect(state.step("out")).toBe(0.25);
    expect(state.step("in")).toBe(0.5);
    expect(state.step("in")).toBe(1);
    expect(state.step("in")).toBe(2);
    expect(state.step("in")).toBe(2);
    expect(state.zoom()).toBe(2);
    expect(state.step("out")).toBe(1);
  });

  test("resetNear returns from overview to the near default", () => {
    const state = new ZoomState();
    state.step("out");
    state.step("out");
    expect(state.resetNear()).toBe(1);
    expect(state.zoom()).toBe(1);
  });
});

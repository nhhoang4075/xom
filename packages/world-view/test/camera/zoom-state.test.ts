import { describe, expect, test } from "bun:test";
import { ZoomState } from "#src/camera/zoom-state.ts";

describe("ZoomState", () => {
  test("starts at 1", () => {
    expect(new ZoomState().zoom()).toBe(1);
  });

  test("steps by preset and stops at the ends", () => {
    const state = new ZoomState();
    expect(state.step("out")).toBe(1);
    expect(state.step("in")).toBe(2);
    expect(state.step("in")).toBe(2);
    expect(state.zoom()).toBe(2);
    expect(state.step("out")).toBe(1);
  });
});

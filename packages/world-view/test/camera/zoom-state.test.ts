import { describe, expect, test } from "bun:test";
import { ZoomState } from "#src/camera/zoom-state.ts";

describe("ZoomState", () => {
  test("starts at near 1, or 0.5 under 480 px wide", () => {
    expect(new ZoomState().zoom(1920)).toBe(1);
    expect(new ZoomState().zoom(375)).toBe(0.5);
  });

  test("steps by preset and keeps the choice when the viewport is resized", () => {
    const state = new ZoomState();
    expect(state.step("in", 1920)).toBe(2);
    expect(state.zoom(300)).toBe(2);
    expect(state.step("out", 1920)).toBe(1);
    expect(state.zoom(1000)).toBe(1);
  });

  test("from the small-screen default 0.5 one step in is 1 and out stays at 0.5", () => {
    expect(new ZoomState().step("in", 375)).toBe(1);
    expect(new ZoomState().step("out", 375)).toBe(0.5);
  });

  test("overview goes to the smallest preset", () => {
    const state = new ZoomState();
    state.overview();
    expect(state.zoom(1920)).toBe(0.5);
  });
});

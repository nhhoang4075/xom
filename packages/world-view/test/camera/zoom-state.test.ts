import { describe, expect, test } from "bun:test";
import { ZoomState } from "#src/camera/zoom-state.ts";

const MAP = { width: 1920, height: 1120 };
const laptop = { width: 1920, height: 1120 };

describe("ZoomState", () => {
  test("starts at near 1, or 0.75 under 480 px wide", () => {
    expect(new ZoomState(MAP).zoom(laptop)).toBe(1);
    expect(new ZoomState(MAP).zoom({ width: 375, height: 667 })).toBe(0.75);
  });

  test("steps by preset and keeps the choice when the viewport is resized", () => {
    const state = new ZoomState(MAP);
    expect(state.step("out", laptop)).toBe(0.75);
    expect(state.zoom({ width: 300, height: 600 })).toBe(0.75);
    expect(state.step("out", laptop)).toBe(0.625);
    expect(state.zoom({ width: 1000, height: 700 })).toBe(0.625);
  });

  test("from the small-screen default 0.75 one step in is 1 and one step out is 0.625", () => {
    const phone = { width: 375, height: 667 };
    expect(new ZoomState(MAP).step("in", phone)).toBe(1);
    expect(new ZoomState(MAP).step("out", phone)).toBe(0.625);
  });

  test("reaching the fit preset follows the viewport afterwards", () => {
    const wide = { width: 2400, height: 1400 };
    const state = new ZoomState(MAP);
    expect(state.step("in", wide)).toBeCloseTo(1.25, 10);
    expect(state.zoom({ width: 2600, height: 1500 })).toBeCloseTo(1500 / 1120, 10);
  });

  test("zooming out stops at 0.5 even when the whole map would fit at a smaller zoom", () => {
    const phone = { width: 375, height: 667 };
    const state = new ZoomState(MAP);
    for (let i = 0; i < 12; i++) state.step("out", phone);
    expect(state.zoom(phone)).toBe(0.5);
  });

  test("an empty viewport never gives a zero zoom", () => {
    const state = new ZoomState(MAP);
    state.step("in", { width: 2400, height: 1400 });
    expect(state.zoom({ width: 0, height: 0 })).toBe(0.75);
  });
});

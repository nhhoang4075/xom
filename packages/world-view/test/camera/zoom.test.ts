import { describe, expect, test } from "bun:test";
import { defaultZoom, indicatorScale } from "#src/camera/zoom.ts";

describe("defaultZoom", () => {
  test("1 from 480 px wide up", () => {
    expect(defaultZoom(480)).toBe(1);
    expect(defaultZoom(1440)).toBe(1);
  });
  test("0.75 under 480 px wide", () => {
    expect(defaultZoom(479)).toBe(0.75);
    expect(defaultZoom(375)).toBe(0.75);
  });
});

describe("indicatorScale", () => {
  test("is the inverse of the zoom", () => {
    expect(indicatorScale(1)).toBe(1);
    expect(indicatorScale(0.5)).toBe(2);
    expect(indicatorScale(2) * 2).toBe(1);
  });
});

import { describe, expect, test } from "bun:test";
import { minimapDestination } from "#src/app/s/[spaceId]/_components/hud/minimap-destination.ts";
import { HeldKeys, steer } from "#src/lib/world/input.ts";

function preview(scale: number, left: number, top: number) {
  return {
    viewBox: { baseVal: { x: 64, y: 32, width: 320, height: 160 } },
    getScreenCTM: () => ({
      inverse: () => ({
        a: 1 / scale,
        b: 0,
        c: 0,
        d: 1 / scale,
        e: 64 - left / scale,
        f: 32 - top / scale,
      }),
    }),
  } as unknown as Parameters<typeof minimapDestination>[0];
}

describe("minimap destination", () => {
  test("maps the same world point across screen offsets and preview scales", () => {
    expect(minimapDestination(preview(0.5, 10, 20), { x: 66, y: 54 })).toEqual({ x: 176, y: 100 });
    expect(minimapDestination(preview(0.25, 100, 220), { x: 128, y: 237 })).toEqual({ x: 176, y: 100 });
  });

  test("ignores padding outside the SVG viewBox and its exclusive far edge", () => {
    expect(minimapDestination(preview(0.5, 10, 20), { x: 9, y: 50 })).toBeNull();
    expect(minimapDestination(preview(0.5, 10, 20), { x: 100, y: 100 })).toBeNull();
  });

  test("supports keyboard activation at the center without pointer coordinates", () => {
    expect(minimapDestination(preview(0.5, 10, 20), null)).toEqual({ x: 224, y: 112 });
  });

  test("held movement keys interrupt the auto-walk instead of sending both intents", () => {
    const held = new HeldKeys();
    let active = true;
    const walk = {
      cancel: () => {
        active = false;
      },
      next: () => ({ dx: 1 as const, dy: 0 as const }),
    };
    expect(steer(held.intent(), walk)).toEqual({ dx: 1, dy: 0 });
    held.press("arrowdown");
    expect(steer(held.intent(), walk)).toEqual({ dx: 0, dy: 1 });
    expect(active).toBe(false);
  });
});

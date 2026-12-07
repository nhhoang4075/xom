import { describe, expect, test } from "bun:test";
import { TAP_SLOP_PX, TapTracker } from "#src/camera/tap-tracker.ts";

const at = (id: number, x: number) => ({ id, x, y: 0 });

describe("TapTracker", () => {
  test("press and release in place is a tap", () => {
    const taps = new TapTracker();
    taps.start(at(0, 10));
    expect(taps.end(at(0, 10 + TAP_SLOP_PX))).toBe(true);
  });

  test("a drag is not a tap, even when it returns to the start", () => {
    const taps = new TapTracker();
    taps.start(at(0, 10));
    taps.move(at(0, 60));
    expect(taps.end(at(0, 10))).toBe(false);
  });

  test("reads a pointer whose coordinates are getters, as Phaser's are", () => {
    class Pointer {
      id = 0;
      position = 10;
      get x() {
        return this.position;
      }
      get y() {
        return 0;
      }
    }
    const pointer = new Pointer();
    const taps = new TapTracker();
    taps.start(pointer);
    pointer.position = 60;
    expect(taps.end(pointer)).toBe(false);
  });

  test("a pinch is not a tap", () => {
    const taps = new TapTracker();
    taps.start(at(1, 10));
    taps.start(at(2, 200));
    expect(taps.end(at(2, 200))).toBe(false);
    expect(taps.end(at(1, 10))).toBe(false);
  });

  test("a release without a press on the map is ignored", () => {
    expect(new TapTracker().end(at(0, 10))).toBe(false);
  });
});

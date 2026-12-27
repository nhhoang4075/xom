import { describe, expect, test } from "bun:test";
import {
  PINCH_STEP_RATIO,
  PinchStepper,
  WHEEL_COOLDOWN_MS,
  WHEEL_STEP_DELTA,
  WheelStepper,
} from "#src/camera/zoom-gestures.ts";

describe("WheelStepper", () => {
  test("one mouse notch steps one preset: up zooms in, down zooms out", () => {
    expect(new WheelStepper().push(-WHEEL_STEP_DELTA, 0)).toBe("in");
    expect(new WheelStepper().push(WHEEL_STEP_DELTA, 0)).toBe("out");
  });

  test("small trackpad deltas add up to a step instead of stepping every event", () => {
    const wheel = new WheelStepper();
    const results = [0, 1, 2, 3, 4].map((i) => wheel.push(-30, i * 10));
    expect(results).toEqual([null, null, null, "in", null]);
  });

  test("a wheel flick that keeps coming steps once per cooldown, not once per event", () => {
    const wheel = new WheelStepper();
    expect(wheel.push(-120, 0)).toBe("in");
    expect(wheel.push(-120, WHEEL_COOLDOWN_MS - 1)).toBeNull();
    expect(wheel.push(-120, WHEEL_COOLDOWN_MS)).toBe("in");
  });

  test("turning the wheel around drops the sum collected in the other direction", () => {
    const wheel = new WheelStepper();
    expect(wheel.push(-60, 0)).toBeNull();
    expect(wheel.push(60, 10)).toBeNull();
    expect(wheel.push(60, 20)).toBe("out");
  });
});

describe("PinchStepper", () => {
  test("the first distance is the baseline and does not step", () => {
    expect(new PinchStepper().move(200)).toBeNull();
  });

  test("spreading the fingers by the ratio zooms in, closing them zooms out, then the baseline moves", () => {
    const pinch = new PinchStepper();
    pinch.move(200);
    expect(pinch.move(200 * PINCH_STEP_RATIO - 1)).toBeNull();
    expect(pinch.move(200 * PINCH_STEP_RATIO)).toBe("in");
    expect(pinch.move(250)).toBeNull();
    expect(pinch.move(250 / PINCH_STEP_RATIO)).toBe("out");
  });

  test("lifting a finger starts a new gesture", () => {
    const pinch = new PinchStepper();
    pinch.move(200);
    pinch.end();
    expect(pinch.move(400)).toBeNull();
  });
});

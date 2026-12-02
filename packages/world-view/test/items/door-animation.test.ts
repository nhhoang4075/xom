import { describe, expect, test } from "bun:test";
import { TEAM_OFFICE_MAP_DATA } from "@xom/core/sim";
import { DOOR_FRAMES_PER_SECOND, DoorAnimation } from "#src/items/door-animation.ts";
import { DoorStates } from "#src/items/door-states.ts";
import { type ItemKind, itemFrameCount, itemStateColumn, type RenderMap } from "#src/maps/render-map.ts";
import teamOffice from "#src/maps/team-office.render.json" with { type: "json" };

const STEP_MS = 1000 / 12;
const SURGERY_FRAMES = 6;
const VERTICAL_FRAMES = 4;

function runFor(animation: DoorAnimation, fromMs: number, toMs: number): number {
  let frame = animation.frame;
  for (let t = fromMs; t <= toMs; t += 1) frame = animation.advance(t);
  return frame;
}

describe("door animation speed", () => {
  test("the default speed is 12 frames per second", () => {
    expect(DOOR_FRAMES_PER_SECOND).toBe(12);
    expect(new DoorAnimation(SURGERY_FRAMES).framesPerSecond).toBe(12);
  });

  test("a closed door stays on frame 0 and is settled", () => {
    const animation = new DoorAnimation(SURGERY_FRAMES);
    expect(animation.advance(0)).toBe(0);
    expect(animation.advance(5000)).toBe(0);
    expect(animation.settled).toBe(true);
  });
});

describe("opening", () => {
  test("plays frame by frame from 0 up to the last frame, one frame every 1/12 s", () => {
    const animation = new DoorAnimation(SURGERY_FRAMES);
    animation.advance(0);
    animation.setOpen(true);
    const seen: number[] = [];
    for (let k = 1; k <= SURGERY_FRAMES - 1; k++) {
      expect(animation.advance(Math.ceil(k * STEP_MS) - 1)).toBe(k - 1);
      seen.push(animation.advance(Math.ceil(k * STEP_MS)));
    }
    expect(seen).toEqual([1, 2, 3, 4, 5]);
    expect(animation.settled).toBe(true);
  });

  test("never passes the last frame, however long the clock runs", () => {
    const animation = new DoorAnimation(VERTICAL_FRAMES);
    animation.advance(0);
    animation.setOpen(true);
    expect(animation.advance(10_000)).toBe(VERTICAL_FRAMES - 1);
    expect(animation.advance(20_000)).toBe(VERTICAL_FRAMES - 1);
  });

  test("a big clock jump lands on the last frame at once", () => {
    const animation = new DoorAnimation(SURGERY_FRAMES);
    animation.advance(0);
    animation.setOpen(true);
    expect(animation.advance(60_000)).toBe(SURGERY_FRAMES - 1);
  });
});

describe("closing", () => {
  function opened(frames: number): DoorAnimation {
    const animation = new DoorAnimation(frames);
    animation.advance(0);
    animation.setOpen(true);
    animation.advance(10_000);
    return animation;
  }

  test("plays backwards from the open frame to frame 0 and stops there", () => {
    const animation = opened(SURGERY_FRAMES);
    animation.setOpen(false);
    const seen: number[] = [];
    for (let k = 1; k <= SURGERY_FRAMES - 1; k++)
      seen.push(animation.advance(10_000 + Math.ceil(k * STEP_MS)));
    expect(seen).toEqual([4, 3, 2, 1, 0]);
    expect(animation.advance(30_000)).toBe(0);
    expect(animation.settled).toBe(true);
  });
});

describe("a flip in the middle of the animation", () => {
  test("closing while opening continues backwards from the current frame", () => {
    const animation = new DoorAnimation(SURGERY_FRAMES);
    animation.advance(0);
    animation.setOpen(true);
    expect(runFor(animation, 1, 250)).toBe(3);
    animation.setOpen(false);
    expect(animation.frame).toBe(3);
    expect(animation.advance(250 + Math.ceil(STEP_MS))).toBe(2);
    expect(animation.advance(250 + Math.ceil(2 * STEP_MS))).toBe(1);
  });

  test("opening while closing continues forwards from the current frame", () => {
    const animation = new DoorAnimation(SURGERY_FRAMES);
    animation.advance(0);
    animation.setOpen(true);
    animation.advance(10_000);
    animation.setOpen(false);
    expect(runFor(animation, 10_001, 10_250)).toBe(2);
    animation.setOpen(true);
    expect(animation.frame).toBe(2);
    expect(animation.advance(10_250 + Math.ceil(STEP_MS))).toBe(3);
  });

  test("a flip never jumps to the first or the last frame", () => {
    const animation = new DoorAnimation(SURGERY_FRAMES);
    animation.advance(0);
    let open = true;
    let previous = animation.frame;
    for (let t = 1; t <= 2000; t += 16) {
      if (t % 5 === 0 || t % 7 === 0) open = !open;
      animation.setOpen(open);
      const frame = animation.advance(t);
      expect(Math.abs(frame - previous)).toBeLessThanOrEqual(1);
      previous = frame;
    }
  });
});

describe("the animation only draws", () => {
  test("the collider state of a door follows the avatar at once while the frame is still 0", () => {
    const states = new DoorStates(TEAM_OFFICE_MAP_DATA.doors ?? []);
    const animation = new DoorAnimation(SURGERY_FRAMES);
    animation.advance(0);
    states.follow([{ x: 224, y: 451 }]);
    animation.setOpen(states.isOpen("door:meeting-a"));
    expect(states.isOpen("door:meeting-a")).toBe(true);
    expect(animation.frame).toBe(0);
    expect(animation.settled).toBe(false);
    animation.advance(10_000);
    expect(animation.frame).toBe(SURGERY_FRAMES - 1);
    expect(states.isOpen("door:meeting-a")).toBe(true);
  });

  test("the animation never writes door state: DoorStates keeps its own answer", () => {
    const states = new DoorStates(TEAM_OFFICE_MAP_DATA.doors ?? []);
    const animation = new DoorAnimation(SURGERY_FRAMES);
    animation.setOpen(true);
    animation.advance(0);
    animation.advance(10_000);
    expect(states.signature()).toBe("0".repeat(states.doors.length));
  });
});

describe("frame ranges of the team_office door kinds", () => {
  const map = teamOffice as unknown as RenderMap;
  const kindOf = (key: string): ItemKind => {
    const kind = map.itemKinds.find((k) => k.key === key);
    if (!kind) throw new Error(`no item kind ${key}`);
    return kind;
  };

  test("the surgery door (item_76) has 6 frames, 0 to 5, and the vertical glass door (item_77) 4, 0 to 3", () => {
    expect(kindOf("item_76").doorFrames).toBe(6);
    expect(kindOf("item_77").doorFrames).toBe(4);
    expect(itemFrameCount(kindOf("item_76"))).toBe(6);
    expect(itemFrameCount(kindOf("item_77"))).toBe(4);
  });

  test("frame 0 is the default state column and the last frame the open state column", () => {
    for (const key of ["item_76", "item_77"]) {
      const kind = kindOf(key);
      expect(itemStateColumn(kind, "default")).toBe(0);
      expect(itemStateColumn(kind, "open")).toBe((kind.doorFrames as number) - 1);
    }
  });

  test("the sliding glass door (item_75) is held without an animation and keeps its two state columns", () => {
    const kind = kindOf("item_75");
    expect(kind.doorFrames).toBeUndefined();
    expect(itemFrameCount(kind)).toBe(2);
    expect(itemStateColumn(kind, "open")).toBe(1);
  });
});

import { describe, expect, test } from "bun:test";
import { TEAM_OFFICE_MAP_DATA } from "@xom/core/sim";
import { DoorStates } from "#src/items/door-states.ts";

const doors = () => new DoorStates(TEAM_OFFICE_MAP_DATA.doors ?? []);
const MEETING_A_CENTER = { x: 224, y: 450 };
const MEETING_B_CENTER = { x: 640, y: 450 };

describe("door states from avatar positions", () => {
  test("every door starts closed", () => {
    const states = doors();
    expect(states.doors.length).toBe(6);
    for (const door of states.doors) expect(states.isOpen(door.doorKey)).toBe(false);
  });

  test("a door opens while a foot point is inside its interact circle (radius 80 around the door centre)", () => {
    const states = doors();
    states.follow([{ x: MEETING_A_CENTER.x, y: MEETING_A_CENTER.y + 1 }]);
    expect(states.isOpen("door:meeting-a")).toBe(true);
    expect(states.isOpen("door:meeting-b")).toBe(false);
  });

  test("the foot point used is one pixel above the avatar y", () => {
    const states = doors();
    states.follow([{ x: MEETING_A_CENTER.x, y: MEETING_A_CENTER.y + 81 }]);
    expect(states.isOpen("door:meeting-a")).toBe(true);
    states.follow([{ x: MEETING_A_CENTER.x, y: MEETING_A_CENTER.y + 82 }]);
    expect(states.isOpen("door:meeting-a")).toBe(false);
  });

  test("a door closes again when the avatar leaves", () => {
    const states = doors();
    states.follow([{ x: MEETING_A_CENTER.x, y: MEETING_A_CENTER.y + 1 }]);
    states.follow([{ x: MEETING_A_CENTER.x, y: MEETING_A_CENTER.y + 400 }]);
    expect(states.isOpen("door:meeting-a")).toBe(false);
  });

  test("any avatar opens a door and each door follows its own avatars", () => {
    const states = doors();
    states.follow([
      { x: MEETING_A_CENTER.x, y: MEETING_A_CENTER.y + 1 },
      { x: MEETING_B_CENTER.x, y: MEETING_B_CENTER.y + 1 },
    ]);
    expect(states.isOpen("door:meeting-a")).toBe(true);
    expect(states.isOpen("door:meeting-b")).toBe(true);
    states.follow([{ x: MEETING_B_CENTER.x, y: MEETING_B_CENTER.y + 1 }]);
    expect(states.isOpen("door:meeting-a")).toBe(false);
    expect(states.isOpen("door:meeting-b")).toBe(true);
  });

  test("a door with a press trigger is not opened by standing in its area", () => {
    const states = new DoorStates([
      {
        doorKey: "door:test",
        trigger: "press",
        triggers: [{ type: "rect", x: 0, y: 0, w: 100, h: 100 }],
      },
    ]);
    states.follow([{ x: 50, y: 51 }]);
    expect(states.isOpen("door:test")).toBe(false);
  });

  test("an unknown door is never open and setting it changes nothing", () => {
    const states = doors();
    expect(states.setDoorOpen("door:nope", true)).toBe(false);
    expect(states.isOpen("door:nope")).toBe(false);
  });

  test("the signature changes exactly when a door changes state", () => {
    const states = doors();
    const closed = states.signature();
    states.follow([{ x: MEETING_A_CENTER.x, y: MEETING_A_CENTER.y + 1 }]);
    expect(states.signature()).not.toBe(closed);
    states.follow([]);
    expect(states.signature()).toBe(closed);
  });
});

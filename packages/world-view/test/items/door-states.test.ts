import { describe, expect, test } from "bun:test";
import { TEAM_OFFICE_MAP_DATA } from "@xom/core/sim";
import { DoorStates } from "#src/items/door-states.ts";

const sim = (open: Set<string>) => new DoorStates(TEAM_OFFICE_MAP_DATA.doors ?? [], (key) => open.has(key));

describe("door states read the state of the source", () => {
  test("every door starts as the source says: closed when the source has none open", () => {
    const states = sim(new Set());
    expect(states.doors.length).toBe(6);
    for (const door of states.doors) expect(states.isOpen(door.doorKey)).toBe(false);
  });

  test("a door is open exactly while the source says it is open", () => {
    const open = new Set<string>();
    const states = sim(open);
    open.add("door:meeting-a");
    expect(states.isOpen("door:meeting-a")).toBe(true);
    expect(states.isOpen("door:meeting-b")).toBe(false);
    open.delete("door:meeting-a");
    expect(states.isOpen("door:meeting-a")).toBe(false);
  });

  test("a door the map does not have is never open", () => {
    const states = sim(new Set(["door:nope"]));
    expect(states.isOpen("door:nope")).toBe(false);
  });

  test("the signature changes exactly when a door changes state", () => {
    const open = new Set<string>();
    const states = sim(open);
    const closed = states.signature();
    open.add("door:meeting-a");
    expect(states.signature()).not.toBe(closed);
    open.clear();
    expect(states.signature()).toBe(closed);
  });
});

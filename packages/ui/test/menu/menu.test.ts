import { describe, expect, test } from "bun:test";
import { groupMenuItems, type MenuItem } from "#src/menu/index.ts";

const item = (key: string, danger?: boolean): MenuItem => ({ key, label: key, danger, onSelect: () => {} });

describe("groupMenuItems", () => {
  test("keeps dangerous items apart so they render last, in their given order", () => {
    const groups = groupMenuItems([item("leave", true), item("copy"), item("remove", true), item("open")]);
    expect(groups.regular.map(({ key }) => key)).toEqual(["copy", "open"]);
    expect(groups.danger.map(({ key }) => key)).toEqual(["leave", "remove"]);
  });
});

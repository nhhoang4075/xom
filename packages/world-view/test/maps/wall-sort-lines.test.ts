import { describe, expect, test } from "bun:test";
import { cellKey, wallSortLines } from "#src/maps/wall-sort-lines.ts";

describe("wallSortLines", () => {
  const kind = (key: string, sortY: number, cells: { x: number; y: number }[]) => ({ key, sortY, cells });

  test("a cell is named by its bottom-left corner: x / 32 and y / 32 - 1", () => {
    const lines = wallSortLines({ walls: [kind("a", 0, [{ x: 864, y: 32 }])] });
    expect([...lines.keys()]).toEqual([cellKey(27, 0)]);
  });

  test("the sort line is the cell bottom minus the exported sortY (negative sortY is below the cell)", () => {
    const lines = wallSortLines({
      walls: [kind("thin", 0, [{ x: 864, y: 32 }]), kind("faced", -32, [{ x: 64, y: 448 }])],
    });
    expect(lines.get("27,0")).toBe(32);
    expect(lines.get("2,13")).toBe(480);
  });

  test("a cell listed twice or off the tile grid is an error", () => {
    expect(() =>
      wallSortLines({ walls: [kind("a", 0, [{ x: 32, y: 32 }]), kind("b", 0, [{ x: 32, y: 32 }])] }),
    ).toThrow("listed twice");
    expect(() => wallSortLines({ walls: [kind("a", 0, [{ x: 33, y: 32 }])] })).toThrow("not aligned");
  });
});

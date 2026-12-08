import { describe, expect, test } from "bun:test";
import { boardDocName, parseBoardDocName } from "#src/rules/collab-doc-name.ts";

const space = "01920000-0000-7000-8000-000000000001";
const item = "01920000-0000-7000-8000-000000000002";

describe("board document name", () => {
  test("has the shape of spec/06 and parses back", () => {
    const name = boardDocName(space, item);
    expect(name).toBe(`space/${space}/board/${item}`);
    expect(parseBoardDocName(name)).toEqual({ spaceId: space, spaceItemId: item });
  });

  test("rejects other kinds and malformed names", () => {
    for (const name of [
      `space/${space}/note/${item}`,
      `space/${space}/board/x`,
      `${boardDocName(space, item)}/y`,
    ])
      expect(parseBoardDocName(name)).toBeNull();
  });
});

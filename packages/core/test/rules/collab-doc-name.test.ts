import { describe, expect, test } from "bun:test";
import { boardDocName, parseBoardDocName } from "#src/rules/collab-doc-name.ts";

const space = "01920000-0000-7000-8000-000000000001";
const page = "01920000-0000-7000-8000-000000000002";

describe("board document name", () => {
  test("has the shape of spec/06 and parses back", () => {
    const name = boardDocName(space, page);
    expect(name).toBe(`space/${space}/board/${page}`);
    expect(parseBoardDocName(name)).toEqual({ spaceId: space, boardPageId: page });
  });

  test("rejects other kinds and malformed names", () => {
    for (const name of [
      `space/${space}/note/${page}`,
      `space/${space}/board/x`,
      `${boardDocName(space, page)}/y`,
    ])
      expect(parseBoardDocName(name)).toBeNull();
  });
});

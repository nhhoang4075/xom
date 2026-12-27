import { describe, expect, test } from "bun:test";
import { boardDocName, noteDocName, parseCollabDocName } from "#src/rules/collab-doc-name.ts";

const spaceId = "01920000-0000-7000-8000-000000000001";
const collabDocId = "01920000-0000-7000-8000-000000000002";

describe("collab document name", () => {
  test("boards and notes have the shape of spec/06 and parse back", () => {
    const board = boardDocName(spaceId, collabDocId);
    const note = noteDocName(spaceId, collabDocId);
    expect(board).toBe(`space/${spaceId}/board/${collabDocId}`);
    expect(note).toBe(`space/${spaceId}/note/${collabDocId}`);
    expect(parseCollabDocName(board)).toEqual({ spaceId, kind: "board", collabDocId });
    expect(parseCollabDocName(note)).toEqual({ spaceId, kind: "note", collabDocId });
  });

  test("rejects other kinds and malformed names", () => {
    for (const name of [
      `space/${spaceId}/file/${collabDocId}`,
      `space/${spaceId}/note/x`,
      `${boardDocName(spaceId, collabDocId)}/y`,
      `x/${noteDocName(spaceId, collabDocId)}`,
    ])
      expect(parseCollabDocName(name)).toBeNull();
  });
});

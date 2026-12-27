import { describe, expect, test } from "bun:test";
import { collabItemFrom } from "#src/app/s/[spaceId]/_components/use-collab-route.ts";
import { REFUSAL_LABELS } from "#src/lib/collab/collab-status.ts";

const ID = "01a250b9-29a1-7614-b563-86c6d84afca2";

describe("whiteboard and note route state (spec/11 S11)", () => {
  test("reads the open item and its kind", () => {
    expect(collabItemFrom(`?board=${ID}`)).toEqual({ kind: "board", spaceItemId: ID });
    expect(collabItemFrom(`?note=${ID}`)).toEqual({ kind: "note", spaceItemId: ID });
  });

  test("ignores a missing or malformed id", () => {
    for (const search of ["", "?note=", "?note=x", "?board=1&note=2"])
      expect(collabItemFrom(search)).toBeNull();
  });

  test("a refused note never talks about a whiteboard", () => {
    for (const text of Object.values(REFUSAL_LABELS.note)) expect(text).not.toContain("bảng");
  });
});

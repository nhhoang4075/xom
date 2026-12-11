import { describe, expect, test } from "bun:test";
import type { CollabDoc } from "@xom/protocol";
import { boardForItem, boardZoneId } from "#src/lib/collab/boards.ts";
import { isAllowedLibraryUrl } from "#src/lib/collab/library-storage.ts";

const doc = (spaceItemId: string, templateObjectKey: string | null, zoneId: string | null) =>
  ({ spaceItemId, templateObjectKey, zoneId }) as CollabDoc;

const docs = [
  doc("b1", "meeting-a-whiteboard", "z1"),
  doc("b2", "meeting-b-whiteboard", "z2"),
  doc("b3", null, null),
];

describe("which board a map item opens", () => {
  test("matches on the template object key", () => {
    expect(boardForItem(docs, "meeting-b-whiteboard")).toBe("b2");
  });

  test("opens nothing for an item without a key or without a board", () => {
    expect(boardForItem(docs, undefined)).toBeNull();
    expect(boardForItem(docs, "lobby-board")).toBeNull();
  });

  test("names the room of an open board", () => {
    expect(boardZoneId(docs, "b1")).toBe("z1");
    expect(boardZoneId(docs, "b3")).toBeNull();
    expect(boardZoneId(docs, "missing")).toBeNull();
  });
});

describe("which library links are accepted", () => {
  const ok =
    "https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/main/libraries/g-script/forms.excalidrawlib";
  test("accepts a library of the public repository", () => {
    expect(isAllowedLibraryUrl(ok)).toBe(true);
  });

  test("refuses other hosts, paths that climb out, and other files", () => {
    expect(isAllowedLibraryUrl(ok.replace("raw.githubusercontent.com", "evil.example"))).toBe(false);
    expect(isAllowedLibraryUrl(ok.replace("main/", "main/../../evil/repo/main/"))).toBe(false);
    expect(isAllowedLibraryUrl(ok.replace("main/", "main/%2e%2e/x/"))).toBe(false);
    expect(isAllowedLibraryUrl(ok.replace("https:", "http:"))).toBe(false);
    expect(isAllowedLibraryUrl(ok.replace(".excalidrawlib", ".json"))).toBe(false);
  });
});

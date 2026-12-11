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
  const site =
    "https://libraries.excalidraw.com/libraries/anna-pastushko/architecture-diagram-components.excalidrawlib";
  const raw =
    "https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/main/libraries/g-script/forms.excalidrawlib";

  test("accepts the link given by the libraries site and a library of the public repository", () => {
    expect(isAllowedLibraryUrl(site)).toBe(true);
    expect(isAllowedLibraryUrl(raw)).toBe(true);
  });

  test("refuses other hosts, look-alike hosts, other paths and unusual forms", () => {
    expect(isAllowedLibraryUrl(site.replace("libraries.excalidraw.com", "evil.example"))).toBe(false);
    expect(
      isAllowedLibraryUrl(site.replace("libraries.excalidraw.com", "libraries.excalidraw.com.evil.com")),
    ).toBe(false);
    expect(isAllowedLibraryUrl(site.replace("libraries.excalidraw.com", "a.libraries.excalidraw.com"))).toBe(
      false,
    );
    expect(isAllowedLibraryUrl(site.replace("/libraries/", "/other/"))).toBe(false);
    expect(isAllowedLibraryUrl(site.replace("/libraries/", "/libraries/../x/"))).toBe(false);
    expect(isAllowedLibraryUrl(site.replace("/libraries/", "/libraries/%2e%2e/x/"))).toBe(false);
    expect(isAllowedLibraryUrl(site.replace("https://", "https://user:pw@"))).toBe(false);
    expect(isAllowedLibraryUrl(site.replace("excalidraw.com/", "excalidraw.com:8443/"))).toBe(false);
    expect(isAllowedLibraryUrl(site.replace("https:", "http:"))).toBe(false);
    expect(isAllowedLibraryUrl(site.replace(".excalidrawlib", ".json"))).toBe(false);
    expect(isAllowedLibraryUrl(raw.replace("raw.githubusercontent.com", "evil.example"))).toBe(false);
    expect(isAllowedLibraryUrl(raw.replace("main/", "main/../../evil/repo/main/"))).toBe(false);
  });
});

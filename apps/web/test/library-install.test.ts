import { describe, expect, test } from "bun:test";
import { readLibraryInstall } from "#src/lib/collab/library-install.ts";

const lib = "https%3A%2F%2Flibraries.excalidraw.com%2Flibraries%2Fa%2Fb.excalidrawlib";

describe("reading and clearing a library install link", () => {
  test("takes the library and token from the hash and leaves the board in the address", () => {
    const { install, cleanHref } = readLibraryInstall(
      `https://xom.app/s/s1?board=b1#addLibrary=${lib}&token=t1`,
    );
    expect(install).toEqual({
      libraryUrl: "https://libraries.excalidraw.com/libraries/a/b.excalidrawlib",
      token: "t1",
    });
    expect(cleanHref).toBe("/s/s1?board=b1");
  });

  test("keeps other hash and query parameters", () => {
    const { cleanHref } = readLibraryInstall(
      `https://xom.app/s/s1?board=b1&x=2#keep=1&addLibrary=${lib}&token=t`,
    );
    expect(cleanHref).toBe("/s/s1?board=b1&x=2#keep=1");
  });

  test("also reads the query form", () => {
    const { install, cleanHref } = readLibraryInstall(
      `https://xom.app/s/s1?addLibrary=${lib}&token=t&board=b1`,
    );
    expect(install?.token).toBe("t");
    expect(cleanHref).toBe("/s/s1?board=b1");
  });

  test("an address without a link has nothing to take and stays the same", () => {
    const { install, cleanHref } = readLibraryInstall("https://xom.app/s/s1?board=b1");
    expect(install).toBeNull();
    expect(cleanHref).toBe("/s/s1?board=b1");
  });
});

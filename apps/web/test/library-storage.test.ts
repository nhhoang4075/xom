import { describe, expect, test } from "bun:test";
import type { LibraryItem, WhiteboardLibrary } from "@xom/protocol";
import { ApiError } from "#src/lib/api/client.ts";
import { type LibraryRemote, sharedLibraryStorage } from "#src/lib/collab/library-storage.ts";

const item = (id: string): LibraryItem => ({ id, status: "unpublished", created: 0, elements: [] });
const lib = (ids: string[], version: number): WhiteboardLibrary => ({
  items: ids.map(item),
  version,
  updatedAt: null,
});
const asItems = (ids: string[]) => ids.map(item) as never;

function fake(initial: WhiteboardLibrary, conflictOnce = false) {
  let server = initial;
  let conflicts = conflictOnce ? 1 : 0;
  const puts: { ids: string[]; base: number }[] = [];
  const remote: LibraryRemote = {
    get: async () => server,
    put: async (items, base) => {
      if (conflicts > 0) {
        conflicts--;
        server = lib([...server.items.map((i) => i.id), "theirs"], server.version + 1);
        throw new ApiError(409, "conflict", "conflict");
      }
      puts.push({ ids: items.map((i) => i.id), base });
      server = { items, version: base + 1, updatedAt: null };
      return server;
    },
  };
  return { remote, puts, server: () => server };
}

describe("shared whiteboard library storage", () => {
  test("loads the library of the xóm and saves with the version it loaded", async () => {
    const f = fake(lib(["a"], 3));
    const storage = sharedLibraryStorage(f.remote, false);
    expect(((await storage.load()).libraryItems as readonly { id: string }[]).map((i) => i.id)).toEqual([
      "a",
    ]);
    await storage.save({ libraryItems: asItems(["a", "b"]) });
    expect(f.puts).toEqual([{ ids: ["a", "b"], base: 3 }]);
  });

  test("on a conflict loads the new version, merges by id and tries again once", async () => {
    const f = fake(lib(["a"], 1), true);
    const storage = sharedLibraryStorage(f.remote, false);
    await storage.load();
    await storage.save({ libraryItems: asItems(["a", "mine"]) });
    expect(f.puts).toEqual([{ ids: ["a", "theirs", "mine"], base: 2 }]);
  });

  test("a guest never writes", async () => {
    const f = fake(lib([], 0));
    const storage = sharedLibraryStorage(f.remote, true);
    await storage.load();
    await storage.save({ libraryItems: asItems(["x"]) });
    expect(f.puts).toEqual([]);
  });
});

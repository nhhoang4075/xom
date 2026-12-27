import { describe, expect, test } from "bun:test";
import * as Y from "yjs";
import { BoardDocument } from "#src/lib/collab/board-document.ts";
import { INITIAL_COLLAB_STATUS, saveState } from "#src/lib/collab/collab-status.ts";
import { isNewer, mergeScene } from "#src/lib/collab/scene-sync.ts";

const element = (id: string, version: number, versionNonce = 5, index = "a0") => ({
  id,
  version,
  versionNonce,
  index,
});

function exchange(a: Y.Doc, b: Y.Doc) {
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
}

describe("scene sync", () => {
  test("a higher version wins, a tie goes to the lower nonce", () => {
    expect(isNewer(element("a", 2), element("a", 1))).toBe(true);
    expect(isNewer(element("a", 1), element("a", 2))).toBe(false);
    expect(isNewer(element("a", 2, 1), element("a", 2, 9))).toBe(true);
    expect(isNewer(element("a", 2, 9), element("a", 2, 9))).toBe(false);
  });

  test("merging keeps strokes from both sides in index order", () => {
    const merged = mergeScene(
      [element("mine", 1, 1, "a2"), element("both", 3)],
      [element("theirs", 1, 1, "a1"), element("both", 2)],
    );
    expect(merged.map((e) => e.id)).toEqual(["both", "theirs", "mine"]);
    expect(merged[0]?.version).toBe(3);
  });

  test("strokes drawn offline on two machines all survive the reconnect", () => {
    const a = new BoardDocument();
    const b = new BoardDocument();
    a.write([element("a1", 1)]);
    b.write([element("b1", 1)]);
    exchange(a.doc, b.doc);
    expect(
      a
        .elements()
        .map((e) => e.id)
        .sort(),
    ).toEqual(["a1", "b1"]);
    expect(
      b
        .elements()
        .map((e) => e.id)
        .sort(),
    ).toEqual(["a1", "b1"]);
  });

  test("writes only newer elements and does not report its own writes as remote", () => {
    const board = new BoardDocument();
    let remote = 0;
    board.onRemoteChange(() => remote++);
    expect(board.write([element("a", 2)])).toBe(1);
    expect(board.write([element("a", 2)])).toBe(0);
    expect(board.write([element("a", 1)])).toBe(0);
    expect(remote).toBe(0);
    const other = new BoardDocument();
    other.write([element("z", 1)]);
    Y.applyUpdate(board.doc, Y.encodeStateAsUpdate(other.doc));
    expect(remote).toBe(1);
  });
});

describe("save state", () => {
  test("syncing, saved and offline", () => {
    const online = { ...INITIAL_COLLAB_STATUS, connected: true, synced: true, everSynced: true };
    expect(saveState(INITIAL_COLLAB_STATUS)).toBe("syncing");
    expect(saveState(online)).toBe("saved");
    expect(saveState({ ...online, unsyncedChanges: 1 })).toBe("syncing");
    expect(saveState({ ...online, connected: false })).toBe("offline");
  });
});

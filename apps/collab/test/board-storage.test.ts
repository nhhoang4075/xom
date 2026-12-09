import { describe, expect, test } from "bun:test";
import * as Y from "yjs";
import { boardStorage } from "#src/board-storage.ts";

describe("board storage", () => {
  test("stores 2000 ms after a change and at most 10000 ms later", () => {
    const hooks = boardStorage({} as never);
    expect([hooks.debounce, hooks.maxDebounce]).toEqual([2000, 10_000]);
  });

  test("two documents edited offline merge without losing strokes", () => {
    const first = new Y.Doc();
    const second = new Y.Doc();
    first.getMap("elements").set("a", 1);
    second.getMap("elements").set("b", 2);
    Y.applyUpdate(first, Y.encodeStateAsUpdate(second));
    Y.applyUpdate(second, Y.encodeStateAsUpdate(first));
    expect(first.getMap("elements").toJSON()).toEqual({ a: 1, b: 2 });
    expect(second.getMap("elements").toJSON()).toEqual({ a: 1, b: 2 });
  });
});

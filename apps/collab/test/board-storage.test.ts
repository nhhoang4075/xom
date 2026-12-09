import { afterEach, describe, expect, test } from "bun:test";
import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import {
  BOARD_DEBOUNCE_MS,
  BOARD_MAX_DEBOUNCE_MS,
  type BoardStore,
  type BoardTiming,
  boardStorage,
} from "#src/board-storage.ts";
import { startCollab } from "#src/server.ts";

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const USER = Bun.randomUUIDv7();
const NAME = `space/${Bun.randomUUIDv7()}/board/${Bun.randomUUIDv7()}`;

function memoryStore(initial: Uint8Array | null = null) {
  const saves: { at: number; contributorIds: readonly string[]; state: Uint8Array }[] = [];
  let stored = initial;
  const store: BoardStore = {
    async load() {
      return stored;
    },
    async save(input) {
      stored = input.state;
      saves.push({ at: Date.now(), contributorIds: input.contributorIds, state: input.state });
    },
  };
  return { store, saves };
}

function serve(store: BoardStore, timing: BoardTiming) {
  const hooks = {
    ...boardStorage(store, timing),
    async onAuthenticate() {
      return { userId: USER };
    },
  };
  const collab = startCollab({ port: 0, hooks });
  cleanups.push(() => collab.shutdown());
  return collab.port;
}

function connect(port: number, document = new Y.Doc()) {
  return new Promise<Y.Doc>((resolve) => {
    const provider: HocuspocusProvider = new HocuspocusProvider({
      url: `ws://localhost:${port}`,
      name: NAME,
      document,
      token: "t",
      onSynced: () => resolve(document),
    });
    cleanups.push(() => provider.destroy());
  });
}

describe("board storage defaults", () => {
  test("store 2000 ms after a change and at most 10000 ms later", () => {
    expect([BOARD_DEBOUNCE_MS, BOARD_MAX_DEBOUNCE_MS]).toEqual([2000, 10_000]);
    const hooks = boardStorage({} as never);
    expect([hooks.debounce, hooks.maxDebounce]).toEqual([2000, 10_000]);
  });
});

describe("board storage timing", () => {
  const timing = { debounce: 150, maxDebounce: 500 };

  test("one edit is saved once, after the debounce and not before", async () => {
    const { store, saves } = memoryStore();
    const document = await connect(serve(store, timing));
    const edited = Date.now();
    document.getMap("elements").set("a", 1);
    await sleep(60);
    expect(saves).toHaveLength(0);
    await sleep(400);
    expect(saves).toHaveLength(1);
    expect(saves[0]?.at ? saves[0].at - edited : 0).toBeGreaterThanOrEqual(timing.debounce - 20);
    expect(saves[0]?.contributorIds).toEqual([USER]);
  });

  test("a stream of edits is still saved every maxDebounce, not only when it stops", async () => {
    const { store, saves } = memoryStore();
    const document = await connect(serve(store, timing));
    const started = Date.now();
    let n = 0;
    const timer = setInterval(() => document.getMap("elements").set(`s${n++}`, n), 40);
    await sleep(timing.maxDebounce + 250);
    clearInterval(timer);
    expect(saves.length).toBeGreaterThanOrEqual(1);
    expect((saves[0]?.at ?? 0) - started).toBeLessThanOrEqual(timing.maxDebounce + 150);
  });

  test("a saved board loads again for the next client", async () => {
    const first = new Y.Doc();
    first.getMap("elements").set("kept", 1);
    const { store } = memoryStore(Y.encodeStateAsUpdate(first));
    const document = await connect(serve(store, timing));
    expect(document.getMap("elements").toJSON()).toEqual({ kept: 1 });
  });
});

describe("offline merge", () => {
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

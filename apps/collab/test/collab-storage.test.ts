import { afterEach, describe, expect, test } from "bun:test";
import { HocuspocusProvider } from "@hocuspocus/provider";
import type { SaveCollabDocStateInput } from "@xom/services";
import * as Y from "yjs";
import {
  COLLAB_DEBOUNCE_MS,
  COLLAB_MAX_DEBOUNCE_MS,
  type CollabStore,
  type CollabTiming,
  collabStorage,
} from "#src/collab-storage.ts";
import { startCollab } from "#src/server.ts";

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const USER = Bun.randomUUIDv7();
const NAME = `space/${Bun.randomUUIDv7()}/board/${Bun.randomUUIDv7()}`;

function memoryStore(initial: Uint8Array | null = null) {
  const saves: (SaveCollabDocStateInput & { at: number })[] = [];
  let stored = initial;
  const store: CollabStore = {
    async load() {
      return stored;
    },
    async save(input) {
      stored = input.state;
      saves.push({ at: Date.now(), ...input });
    },
  };
  return { store, saves };
}

function serve(store: CollabStore, timing: CollabTiming, onContributionsSaved?: () => void) {
  const hooks = {
    ...collabStorage(store, timing, onContributionsSaved ? { onContributionsSaved } : {}),
    async onAuthenticate() {
      return { userId: USER };
    },
  };
  const collab = startCollab({ port: 0, hooks });
  cleanups.push(() => collab.shutdown());
  return collab;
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
    expect([COLLAB_DEBOUNCE_MS, COLLAB_MAX_DEBOUNCE_MS]).toEqual([2000, 10_000]);
    const hooks = collabStorage({} as never);
    expect([hooks.debounce, hooks.maxDebounce]).toEqual([2000, 10_000]);
  });
});

describe("board storage timing", () => {
  const timing = { debounce: 150, maxDebounce: 500 };

  test("one edit is saved once, after the debounce and not before", async () => {
    const { store, saves } = memoryStore();
    const document = await connect(serve(store, timing).port);
    const edited = Date.now();
    document.getMap("elements").set("a", 1);
    await sleep(60);
    expect(saves).toHaveLength(0);
    await sleep(400);
    expect(saves).toHaveLength(1);
    expect(saves[0]?.at ? saves[0].at - edited : 0).toBeGreaterThanOrEqual(timing.debounce - 20);
    const [contribution] = saves[0]?.contributions ?? [];
    expect(contribution?.userId).toBe(USER);
    expect(contribution?.updates).toHaveLength(1);
    expect(contribution?.updates[0]?.updatedAt.getTime()).toBeGreaterThanOrEqual(edited);
    expect(contribution?.updates[0]?.updatedAt.getTime()).toBeLessThan(saves[0]?.at ?? 0);
  });

  test("a saved contribution wakes its publisher after the board save commits", async () => {
    const { store, saves } = memoryStore();
    let notifications = 0;
    const document = await connect(serve(store, timing, () => notifications++).port);
    document.getMap("elements").set("stroke", 1);
    await sleep(400);

    expect(saves).toHaveLength(1);
    expect(notifications).toBe(1);
  });

  test("distinct changes survive a debounced save and an already applied update never counts twice", async () => {
    const { store, saves } = memoryStore();
    const { port } = serve(store, timing);
    const document = await connect(port);
    for (let n = 0; n < 20; n++) {
      document.getMap("elements").set("stroke", n);
    }
    await sleep(400);
    expect(saves).toHaveLength(1);
    const [contribution] = saves[0]?.contributions ?? [];
    expect(contribution?.userId).toBe(USER);
    expect(contribution?.updates).toHaveLength(20);
    expect(new Set(contribution?.updates.map(({ id }) => id)).size).toBe(20);

    const replay = new Y.Doc();
    Y.applyUpdate(replay, Y.encodeStateAsUpdate(document));
    await connect(port, replay);
    await sleep(400);
    expect(saves).toHaveLength(1);
  });

  test("a stream of edits is still saved every maxDebounce, not only when it stops", async () => {
    const { store, saves } = memoryStore();
    const document = await connect(serve(store, timing).port);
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
    const document = await connect(serve(store, timing).port);
    expect(document.getMap("elements").toJSON()).toEqual({ kept: 1 });
  });

  test("a transient failed save retries the final update on its own with the same evidence", async () => {
    const { store } = memoryStore();
    const saved = Promise.withResolvers<void>();
    const attempts: SaveCollabDocStateInput[] = [];
    const { port } = serve(
      {
        load: (name) => store.load(name),
        async save(input) {
          attempts.push(input);
          if (attempts.length === 1) throw new Error("Temporary database outage");
          await store.save(input);
          saved.resolve();
        },
      },
      timing,
    );
    const document = await connect(port);
    document.getMap("elements").set("last-stroke", 1);
    await saved.promise;

    expect(attempts).toHaveLength(2);
    expect(attempts[0]?.contributions[0]?.updates).toHaveLength(1);
    expect(attempts[1]?.contributions).toEqual(attempts[0]?.contributions);
    const restored = new Y.Doc();
    Y.applyUpdate(restored, (await store.load(NAME))!);
    expect(restored.getMap("elements").toJSON()).toEqual({ "last-stroke": 1 });
  });

  test("shutdown waits for the pending board save to finish", async () => {
    const { store, saves } = memoryStore();
    const collab = serve(store, { debounce: 2000, maxDebounce: 10_000 });
    const document = await connect(collab.port);
    const observer = await connect(collab.port);
    const received = new Promise<void>((resolve) => observer.once("update", () => resolve()));
    document.getMap("elements").set("last-stroke", 1);
    await received;
    expect(saves).toHaveLength(0);

    await collab.shutdown();

    expect(saves).toHaveLength(1);
    expect(saves[0]?.contributions[0]?.updates).toHaveLength(1);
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

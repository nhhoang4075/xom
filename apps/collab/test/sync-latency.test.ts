import { afterEach, describe, expect, test } from "bun:test";
import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { startCollab } from "#src/server.ts";

const TARGET_MS = 300;
const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function open(port: number) {
  return new Promise<{ document: Y.Doc; provider: HocuspocusProvider }>((resolve) => {
    const document = new Y.Doc();
    const provider: HocuspocusProvider = new HocuspocusProvider({
      url: `ws://localhost:${port}`,
      name: "board",
      document,
      onSynced: () => resolve({ document, provider }),
    });
    cleanups.push(() => provider.destroy());
  });
}

describe("whiteboard sync (F-COL-01)", () => {
  test(`10 people drawing at once see every stroke within ${TARGET_MS} ms`, async () => {
    const collab = startCollab({ port: 0, hooks: {} });
    cleanups.push(() => collab.shutdown());
    const people = await Promise.all(Array.from({ length: 10 }, () => open(collab.port)));
    const delays: number[] = [];
    const arrivals = people.flatMap(({ document }, viewer) =>
      people.map(
        (_, author) =>
          new Promise<void>((resolve) => {
            if (viewer === author) return resolve();
            const sentAt = performance.now();
            const watch = () => {
              if (!document.getMap("strokes").has(`p${author}`)) return;
              delays.push(performance.now() - sentAt);
              document.off("update", watch);
              resolve();
            };
            document.on("update", watch);
          }),
      ),
    );
    for (const [author, { document }] of people.entries())
      document.getMap("strokes").set(`p${author}`, author);
    await Promise.all(arrivals);
    expect(delays).toHaveLength(10 * 9);
    expect(Math.max(...delays)).toBeLessThan(TARGET_MS);
  });

  test("a client that drew offline and reconnects merges without losing a stroke", async () => {
    const collab = startCollab({ port: 0, hooks: {} });
    cleanups.push(() => collab.shutdown());
    const offline = await open(collab.port);
    const online = await open(collab.port);
    const socket = offline.provider.configuration.websocketProvider;
    socket.disconnect();
    await new Promise((resolve) => setTimeout(resolve, 100));
    offline.document.getMap("strokes").set("offline", 1);
    online.document.getMap("strokes").set("online", 2);
    const merged = new Promise<void>((resolve) => {
      const check = () => {
        if (Object.keys(offline.document.getMap("strokes").toJSON()).length === 2) resolve();
      };
      offline.document.on("update", check);
    });
    await socket.connect();
    await merged;
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(online.document.getMap("strokes").toJSON()).toEqual({ offline: 1, online: 2 });
    expect(offline.document.getMap("strokes").toJSON()).toEqual({ offline: 1, online: 2 });
  });
});

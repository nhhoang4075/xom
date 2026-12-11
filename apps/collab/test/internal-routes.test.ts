import { afterEach, describe, expect, test } from "bun:test";
import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { type InternalBoardOps, internalRoutes } from "#src/internal-routes.ts";
import { startCollab } from "#src/server.ts";

const SPACE = "01920000-0000-7000-8000-000000000001";
const FROM = "01920000-0000-7000-8000-000000000002";
const TO = "01920000-0000-7000-8000-000000000003";
const SECRET = "internal-secret-0123456789abcdef";
const HEADER = "x-collab-internal-secret";

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function start(secret: string | undefined) {
  const calls: unknown[] = [];
  let server: ReturnType<typeof startCollab> | undefined;
  const ops: InternalBoardOps = {
    connections: (name) => server?.connectionUsers(name) ?? { count: 0, userIds: [] },
    copy: async (input) => {
      calls.push(["copy", input]);
    },
    remove: async (input) => {
      calls.push(["remove", input]);
    },
  };
  server = startCollab({
    port: 0,
    hooks: {
      async onAuthenticate() {
        return { userId: "user-1" };
      },
    },
    internal: internalRoutes(secret, ops),
  });
  cleanups.push(() => server?.shutdown());
  return { base: `http://localhost:${server.port}`, calls, ws: `ws://localhost:${server.port}` };
}

describe("collab internal routes", () => {
  test("a call without the secret, with a wrong one, or while no secret is set is refused and returns no data", async () => {
    const { base, calls } = start(SECRET);
    const path = `/internal/board-docs/${SPACE}/${FROM}/connections`;
    for (const headers of [{} as Record<string, string>, { [HEADER]: "wrong" }, { [HEADER]: `${SECRET}x` }]) {
      const res = await fetch(`${base}${path}`, { headers });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "unauthorized" });
    }
    expect((await fetch(`${base}/internal/board-docs/${SPACE}/${FROM}`, { method: "DELETE" })).status).toBe(
      401,
    );
    expect(calls).toEqual([]);
    const unset = start(undefined);
    const res = await fetch(`${unset.base}${path}`, { headers: { [HEADER]: SECRET } });
    expect(res.status).toBe(401);
    expect(await res.text()).not.toContain("connections");
  });

  test("with the secret it counts the connections to the doc of a page", async () => {
    const { base, ws } = start(SECRET);
    const path = `/internal/board-docs/${SPACE}/${FROM}/connections`;
    const body = async () => (await fetch(`${base}${path}`, { headers: { [HEADER]: SECRET } })).json();
    const count = async () => (await body()).connections;
    expect(await count()).toBe(0);
    const provider = new HocuspocusProvider({
      url: ws,
      name: `space/${SPACE}/board/${FROM}`,
      document: new Y.Doc(),
      token: "t",
    });
    cleanups.push(() => provider.destroy());
    for (let i = 0; i < 50 && (await count()) === 0; i++) await Bun.sleep(20);
    expect(await count()).toBe(1);
    expect((await body()).userIds).toEqual(["user-1"]);
    const second = new HocuspocusProvider({
      url: ws,
      name: `space/${SPACE}/board/${FROM}`,
      document: new Y.Doc(),
      token: "t",
    });
    cleanups.push(() => second.destroy());
    for (let i = 0; i < 50 && (await count()) < 2; i++) await Bun.sleep(20);
    expect(await body()).toEqual({ connections: 2, userIds: ["user-1"] });
    const other = `/internal/board-docs/${SPACE}/${TO}/connections`;
    expect(await (await fetch(`${base}${other}`, { headers: { [HEADER]: SECRET } })).json()).toEqual({
      connections: 0,
      userIds: [],
    });
  });

  test("copy and delete reach the store with the ids of the path", async () => {
    const { base, calls } = start(SECRET);
    const headers = { [HEADER]: SECRET, "content-type": "application/json" };
    const copy = await fetch(`${base}/internal/board-docs/${SPACE}/${FROM}/copy`, {
      method: "POST",
      headers,
      body: JSON.stringify({ toBoardPageId: TO }),
    });
    expect(copy.status).toBe(204);
    const bad = await fetch(`${base}/internal/board-docs/${SPACE}/${FROM}/copy`, {
      method: "POST",
      headers,
      body: JSON.stringify({ toBoardPageId: "x" }),
    });
    expect(bad.status).toBe(400);
    const removed = await fetch(`${base}/internal/board-docs/${SPACE}/${FROM}`, {
      method: "DELETE",
      headers,
    });
    expect(removed.status).toBe(204);
    expect(calls).toEqual([
      ["copy", { spaceId: SPACE, fromBoardPageId: FROM, toBoardPageId: TO }],
      ["remove", { spaceId: SPACE, boardPageId: FROM }],
    ]);
  });

  test("an unknown internal path is 404 and other paths are untouched", async () => {
    const { base } = start(SECRET);
    expect((await fetch(`${base}/internal/other`, { headers: { [HEADER]: SECRET } })).status).toBe(404);
    expect(await (await fetch(`${base}/health`)).text()).toBe("ok");
  });

  test("a WebSocket upgrade to an internal path never reaches the internal routes", async () => {
    const { ws, calls } = start(SECRET);
    const socket = new WebSocket(`${ws}/internal/board-docs/${SPACE}/${FROM}/connections`);
    const received: unknown[] = [];
    socket.onmessage = (event) => received.push(event.data);
    await Bun.sleep(150);
    socket.close();
    expect(received).toEqual([]);
    expect(calls).toEqual([]);
  });
});

import { afterEach, describe, expect, test } from "bun:test";
import { HocuspocusProvider } from "@hocuspocus/provider";
import * as Y from "yjs";
import { loadConfig } from "#src/config/config.ts";
import { refuseEveryConnection, startCollab } from "#src/server.ts";

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function serve(hooks: Parameters<typeof startCollab>[0]["hooks"]) {
  const collab = startCollab({ port: 0, hooks });
  cleanups.push(() => collab.shutdown());
  return `ws://localhost:${collab.port}`;
}

function connect(url: string, document: Y.Doc, onFail: () => void = () => {}) {
  return new Promise<void>((resolve) => {
    const provider = new HocuspocusProvider({
      url,
      name: "space/s/board/b",
      document,
      token: "token",
      onSynced: () => resolve(),
      onAuthenticationFailed: () => {
        onFail();
        resolve();
      },
    });
    cleanups.push(() => provider.destroy());
  });
}

describe("collab server", () => {
  test("refuses every connection until authentication exists", async () => {
    let failed = false;
    await connect(serve(refuseEveryConnection), new Y.Doc(), () => {
      failed = true;
    });
    expect(failed).toBe(true);
  });

  test("syncs a Yjs document between two clients on Bun", async () => {
    const url = serve({});
    const first = new Y.Doc();
    const second = new Y.Doc();
    await connect(url, first);
    await connect(url, second);
    const arrived = new Promise<void>((resolve) => second.once("update", () => resolve()));
    first.getText("t").insert(0, "net");
    await arrived;
    expect(second.getText("t").toString()).toBe("net");
  });

  test("config uses port 3003 and rejects a bad one", () => {
    const env = { APP_ENV: "test", DATABASE_URL: "postgresql://localhost/xom" };
    expect(loadConfig(env).port).toBe(3003);
    expect(() => loadConfig({ ...env, COLLAB_PORT: "x" })).toThrow("COLLAB_PORT");
    expect(() => loadConfig({ APP_ENV: "production", DATABASE_URL: env.DATABASE_URL })).toThrow(
      "COLLAB_JWKS_URL",
    );
  });
});

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { EddsaTokenSigner, MemoryRateLimiter, randomIds } from "@xom/adapters";
import { WHITEBOARD_LIBRARY_MAX_BODY_BYTES } from "@xom/protocol";
import { ACCESS_TOKEN_AUDIENCE, DEFAULT_CONFIG, type Deps } from "@xom/services";
import { createApp } from "#src/app.ts";

const USER_ID = "0198a000-0000-7000-8000-0000000000a1";
const SPACE_ID = "0198a000-0000-7000-8000-0000000000b2";
const clock = { now: () => new Date() };
const signer = EddsaTokenSigner.ephemeral(clock);
const userRows = {
  from: () => ({
    where: () => ({ limit: async () => [{ id: USER_ID, deletedAt: null, guestExpiresAt: null }] }),
  }),
};

let app: NestExpressApplication;
let base: string;
let token: string;

beforeAll(async () => {
  const deps = {
    db: { select: () => userRows },
    clock,
    ids: randomIds,
    signer,
    rateLimiter: new MemoryRateLimiter(clock),
    config: DEFAULT_CONFIG,
  } as unknown as Deps;
  app = await createApp(
    {
      appEnv: "test",
      databaseUrl: "postgres://unused",
      port: 0,
      webOrigin: "http://web.test",
      apiOrigin: "http://localhost:3001",
      worldUrl: "ws://world.test/ws",
      version: "test",
      trustCfConnectingIp: false,
    },
    deps,
  );
  await app.listen(0);
  base = `${await app.getUrl()}`.replace("[::1]", "localhost").replace("0.0.0.0", "localhost");
  token = await signer.sign({ sub: USER_ID }, { audience: ACCESS_TOKEN_AUDIENCE, ttlSeconds: 60 });
});

afterAll(async () => {
  await app?.close();
});

function put(path: string, body: unknown) {
  return fetch(`${base}/v1${path}`, {
    method: "PUT",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const items = (count: number, padding: number) =>
  Array.from({ length: count }, (_, i) => ({
    id: `item-${i}`,
    status: "unpublished",
    created: 1,
    elements: [{ type: "text", text: "x".repeat(padding) }],
  }));

describe("PUT /spaces/:spaceId/whiteboard-library limits", () => {
  const path = `/spaces/${SPACE_ID}/whiteboard-library`;

  test("a body above 1 MiB answers 413 payload_too_large", async () => {
    const body = { items: items(10, WHITEBOARD_LIBRARY_MAX_BODY_BYTES / 10), baseVersion: 0 };
    expect(JSON.stringify(body).length).toBeGreaterThan(WHITEBOARD_LIBRARY_MAX_BODY_BYTES);
    const res = await put(path, body);
    expect(res.status).toBe(413);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("payload_too_large");
  });

  test("a body above the 100 KB default but under 1 MiB is read, then 201 items fail validation", async () => {
    const body = { items: items(201, 1000), baseVersion: 0 };
    const size = JSON.stringify(body).length;
    expect(size).toBeGreaterThan(100 * 1024);
    expect(size).toBeLessThan(WHITEBOARD_LIBRARY_MAX_BODY_BYTES);
    const res = await put(path, body);
    expect(res.status).toBe(400);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("validation_failed");
  });

  test("other routes keep the 100 KB default", async () => {
    const res = await fetch(`${base}/v1/me`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ displayName: "x".repeat(200 * 1024) }),
    });
    expect(res.status).toBe(413);
  });
});

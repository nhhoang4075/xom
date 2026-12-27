import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { EddsaTokenSigner, MemoryRateLimiter, randomIds } from "@xom/adapters";
import { ACCESS_TOKEN_AUDIENCE, DEFAULT_CONFIG, type Deps } from "@xom/services";
import { createApp } from "#src/app.ts";

const USER_ID = "0198a000-0000-7000-8000-0000000000a1";
const clock = { now: () => new Date() };
const rateLimiter = new MemoryRateLimiter(clock);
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
    rateLimiter,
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

beforeEach(() => rateLimiter.clear());
afterAll(async () => {
  await app?.close();
});

function post(path: string, body: string, contentType: string, key = "body-limit-key") {
  return fetch(`${base}/v1${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": contentType, "idempotency-key": key },
    body,
  });
}

describe("POST /spaces counts bodies rejected before the handler (spec/05 §6: 5/day/user)", () => {
  test.each([
    ["malformed JSON", "{not json", "application/json"],
    ["a wrong Content-Type", "name=x", "text/plain"],
  ])("%s answers 400 five times, then 429", async (_name, body, contentType) => {
    for (let i = 0; i < 5; i++) {
      const res = await post("/spaces", body, contentType);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("bad_request");
    }
    const sixth = await post("/spaces", body, contentType);
    expect(sixth.status).toBe(429);
  });

  test("other routes still reject malformed JSON before authentication", async () => {
    const res = await fetch(`${base}/v1/auth/email/start`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{not json",
    });
    expect(res.status).toBe(400);
  });
});

import { expect, test } from "bun:test";
import type { RateLimiter } from "@xom/core/ports/rate-limiter";
import { AppError } from "@xom/services";
import type { Request, Response } from "express";
import type { ApiConfig } from "#src/config/config.ts";
import { applyRateLimit } from "#src/shared/rate-limit.ts";

const hangingLimiter: RateLimiter = { consume: () => new Promise(() => {}) };

test("applyRateLimit fails closed with 503 when the limiter does not answer in time", async () => {
  const req = { header: () => undefined, ip: "127.0.0.1", socket: {}, body: {}, params: {}, query: {} };
  const res = { setHeader: () => {} };
  const error = await applyRateLimit({
    limiter: hangingLimiter,
    config: { trustCfConnectingIp: false } as ApiConfig,
    operationId: "createSpace",
    rules: [{ limit: 5, window: "day", scope: "user" }],
    req: req as unknown as Request,
    res: res as unknown as Response,
    userId: "user-1",
    timeoutMs: 20,
  }).catch((e: unknown) => e);

  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe("unavailable");
});

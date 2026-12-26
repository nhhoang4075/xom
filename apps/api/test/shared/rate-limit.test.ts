import { expect, test } from "bun:test";
import { FakeClock, MemoryRateLimiter } from "@xom/adapters";
import type { RateLimiter, RateLimitRequest } from "@xom/core/ports/rate-limiter";
import { endpointById } from "@xom/protocol";
import { AppError } from "@xom/services";
import type { Request, Response } from "express";
import type { ApiConfig } from "#src/config/config.ts";
import { applyRateLimit, digestSubject } from "#src/shared/rate-limit.ts";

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

test("startEmailLogin allows 50 distinct emails per IP, ignores repeats, and resets after an hour", async () => {
  const clock = new FakeClock();
  const memoryLimiter = new MemoryRateLimiter(clock);
  const requests: RateLimitRequest[] = [];
  const limiter: RateLimiter = {
    consume(request) {
      requests.push(request);
      return memoryLimiter.consume(request);
    },
  };
  const endpoint = endpointById("startEmailLogin");
  const config = { trustCfConnectingIp: false } as ApiConfig;
  const headers: string[] = [];
  const res = { setHeader: (name: string) => headers.push(name) } as unknown as Response;
  const apply = (email: string) =>
    applyRateLimit({
      limiter,
      config,
      operationId: endpoint.operationId,
      rules: endpoint.rateLimit,
      req: {
        header: () => undefined,
        ip: "203.0.113.10",
        socket: { remoteAddress: "203.0.113.10" },
        body: { email },
        params: {},
        query: {},
      } as unknown as Request,
      res,
      userId: null,
    });

  for (let i = 1; i <= 50; i++) await apply(`student-${i}@example.vn`);
  for (let i = 0; i < 5; i++) await apply(" STUDENT-1@EXAMPLE.VN ");
  expect(headers).toEqual([]);

  const emailStartRequest = requests[1];
  expect(emailStartRequest?.distinctSubject).toBe(digestSubject("student-1@example.vn"));
  expect(emailStartRequest?.key).not.toContain("student-1@example.vn");

  const fiftyFirstError = await apply("student-51@example.vn").catch((error: unknown) => error);
  expect(fiftyFirstError).toBeInstanceOf(AppError);
  expect((fiftyFirstError as AppError).code).toBe("rate_limited");

  clock.advance(3_600_000);
  await expect(apply("student-51@example.vn")).resolves.toBeUndefined();
});

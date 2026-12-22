import { describe, expect, test } from "bun:test";
import type { RateLimiter } from "@xom/core/ports/rate-limiter";

export type RateLimiterUnderTest = { limiter: RateLimiter; advanceSeconds(seconds: number): void };

export function testRateLimiterContract(
  name: string,
  makeLimiter: () => RateLimiterUnderTest,
  namespace: string,
) {
  describe(`RateLimiter contract: ${name}`, () => {
    let seq = 0;
    const key = (scope: string) => `${namespace}:${++seq}:${scope}`;

    test("first request is allowed and reports the spec headers (user, 120 per 60 s)", async () => {
      const { limiter } = makeLimiter();
      const r = await limiter.consume({
        key: key("user"),
        policyName: "user",
        limit: 120,
        windowSeconds: 60,
      });
      expect(r.allowed).toBe(true);
      expect(r.limit).toBe(120);
      expect(r.remaining).toBe(119);
      expect(r.resetSeconds).toBe(60);
      expect(r.retryAfterMs).toBe(0);
      expect(r.policyHeader).toBe('"user";q=120;w=60');
      expect(r.limitHeader).toBe('"user";r=119;t=60');
    });

    test('spec/05 §6 example: 33 used, 26 s into the window => RateLimit "user";r=87;t=34', async () => {
      const { limiter, advanceSeconds } = makeLimiter();
      const k = key("user");
      advanceSeconds(26);
      const r = await limiter.consume({
        key: k,
        policyName: "user",
        limit: 120,
        windowSeconds: 60,
        cost: 33,
      });
      expect(r.allowed).toBe(true);
      expect(r.remaining).toBe(87);
      expect(r.resetSeconds).toBe(34);
      expect(r.policyHeader).toBe('"user";q=120;w=60');
      expect(r.limitHeader).toBe('"user";r=87;t=34');
    });

    test("over the limit: blocked with remaining 0 and retryAfterMs = time left in the window", async () => {
      const { limiter, advanceSeconds } = makeLimiter();
      const k = key("ip");
      const req = { key: k, policyName: "ip", limit: 2, windowSeconds: 60 };
      advanceSeconds(26);
      expect((await limiter.consume(req)).remaining).toBe(1);
      const second = await limiter.consume(req);
      expect(second.allowed).toBe(true);
      expect(second.remaining).toBe(0);
      const third = await limiter.consume(req);
      expect(third.allowed).toBe(false);
      expect(third.remaining).toBe(0);
      expect(third.retryAfterMs).toBe(34_000);
      expect(third.resetSeconds).toBe(34);
      expect(third.limitHeader).toBe('"ip";r=0;t=34');
      expect(third.policyHeader).toBe('"ip";q=2;w=60');
    });

    test("fixed window: the counter resets when the next window starts", async () => {
      const { limiter, advanceSeconds } = makeLimiter();
      const req = { key: key("user"), policyName: "user", limit: 1, windowSeconds: 60 };
      expect((await limiter.consume(req)).allowed).toBe(true);
      expect((await limiter.consume(req)).allowed).toBe(false);
      advanceSeconds(59);
      expect((await limiter.consume(req)).allowed).toBe(false);
      advanceSeconds(1);
      const next = await limiter.consume(req);
      expect(next.allowed).toBe(true);
      expect(next.remaining).toBe(0);
      expect(next.resetSeconds).toBe(60);
    });

    test("distinct subjects count once per hour and reset with the fixed window", async () => {
      const { limiter, advanceSeconds } = makeLimiter();
      const req = { key: key("ip-email"), policyName: "ip", limit: 50, windowSeconds: 3600 };

      for (let i = 1; i <= 50; i++) {
        const result = await limiter.consume({ ...req, distinctSubject: `email-digest-${i}` });
        expect(result.allowed).toBe(true);
      }

      const repeated = await limiter.consume({ ...req, distinctSubject: "email-digest-1" });
      expect(repeated.allowed).toBe(true);
      expect(repeated.remaining).toBe(0);

      const fiftyFirst = await limiter.consume({ ...req, distinctSubject: "email-digest-51" });
      expect(fiftyFirst.allowed).toBe(false);
      expect(fiftyFirst.remaining).toBe(0);

      advanceSeconds(3600);
      const nextWindow = await limiter.consume({ ...req, distinctSubject: "email-digest-51" });
      expect(nextWindow.allowed).toBe(true);
      expect(nextWindow.remaining).toBe(49);
    });

    test("distinct subject counting is atomic under concurrency", async () => {
      const { limiter } = makeLimiter();
      const req = { key: key("ip-email-concurrent"), policyName: "ip", limit: 50, windowSeconds: 3600 };
      const results = await Promise.all(
        Array.from({ length: 100 }, (_, i) => limiter.consume({ ...req, distinctSubject: `email-${i}` })),
      );
      expect(results.filter((result) => result.allowed)).toHaveLength(50);
      expect(results.filter((result) => !result.allowed)).toHaveLength(50);
    });

    test("cost takes several units at once; a cost above what is left is blocked", async () => {
      const { limiter } = makeLimiter();
      const req = { key: key("user"), policyName: "user", limit: 10, windowSeconds: 60 };
      const a = await limiter.consume({ ...req, cost: 4 });
      expect(a.allowed).toBe(true);
      expect(a.remaining).toBe(6);
      const b = await limiter.consume({ ...req, cost: 7 });
      expect(b.allowed).toBe(false);
      expect(b.remaining).toBe(0);
    });

    test("different keys, and different window lengths, are counted separately", async () => {
      const { limiter } = makeLimiter();
      const a = key("user");
      const b = key("user");
      expect(
        (await limiter.consume({ key: a, policyName: "user", limit: 1, windowSeconds: 60 })).allowed,
      ).toBe(true);
      expect(
        (await limiter.consume({ key: a, policyName: "user", limit: 1, windowSeconds: 60 })).allowed,
      ).toBe(false);
      expect(
        (await limiter.consume({ key: b, policyName: "user", limit: 1, windowSeconds: 60 })).allowed,
      ).toBe(true);
      const hour = await limiter.consume({ key: a, policyName: "user", limit: 5, windowSeconds: 3600 });
      expect(hour.allowed).toBe(true);
      expect(hour.limitHeader).toBe('"user";r=4;t=3600');
      expect(hour.policyHeader).toBe('"user";q=5;w=3600');
    });

    test("atomic under concurrency: 50 parallel requests against a limit of 20 allow exactly 20", async () => {
      const { limiter } = makeLimiter();
      const req = { key: key("user"), policyName: "user", limit: 20, windowSeconds: 60 };
      const results = await Promise.all(Array.from({ length: 50 }, () => limiter.consume(req)));
      expect(results.filter((r) => r.allowed).length).toBe(20);
      expect(results.filter((r) => !r.allowed).length).toBe(30);
      expect(
        results
          .filter((r) => r.allowed)
          .map((r) => r.remaining)
          .sort((x, y) => x - y),
      ).toEqual(Array.from({ length: 20 }, (_, i) => i));
    });
  });
}

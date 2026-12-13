import { describe, expect, test } from "bun:test";
import { ConnectionLimiter } from "#src/rate-limit.ts";

describe("emote:send rate (F-WLD-12)", () => {
  test("a second emote within 1 second is limited, the next second is allowed", () => {
    const limiter = new ConnectionLimiter();
    expect(limiter.check("emote:send", 10_000)).toEqual({ kind: "ok" });
    expect(limiter.check("emote:send", 10_999)).toEqual({ kind: "limited", retryAfterMs: 1 });
    expect(limiter.check("emote:send", 11_000)).toEqual({ kind: "ok" });
  });

  test("each connection, so each person in a space, has its own window", () => {
    const an = new ConnectionLimiter();
    const minh = new ConnectionLimiter();
    expect(an.check("emote:send", 10_000)).toEqual({ kind: "ok" });
    expect(minh.check("emote:send", 10_000)).toEqual({ kind: "ok" });
  });
});

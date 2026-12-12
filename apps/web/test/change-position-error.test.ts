import { describe, expect, test } from "bun:test";
import { formatChangePositionError } from "#src/lib/world/change-position-error.ts";

describe("formatChangePositionError", () => {
  test("rounds rate limit wait time up to whole seconds", () => {
    expect(formatChangePositionError({ code: "rate_limited", retryAfterMs: 1 })).toBe("Vui lòng chờ 1 giây.");
    expect(formatChangePositionError({ code: "rate_limited", retryAfterMs: 1000 })).toBe(
      "Vui lòng chờ 1 giây.",
    );
    expect(formatChangePositionError({ code: "rate_limited", retryAfterMs: 1001 })).toBe(
      "Vui lòng chờ 2 giây.",
    );
  });

  test("maps other rejections to short Vietnamese messages", () => {
    expect(formatChangePositionError({ code: "not_joined" })).toBe("Bạn cần vào xóm để đổi vị trí.");
    expect(formatChangePositionError({ code: "unavailable" })).toBe(
      "Chưa thể đổi vị trí lúc này. Vui lòng thử lại sau.",
    );
    expect(formatChangePositionError({ code: "internal" })).toBe(
      "Không thể đổi vị trí lúc này. Vui lòng thử lại.",
    );
  });
});

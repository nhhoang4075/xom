import { describe, expect, test } from "bun:test";
import {
  consumePrejoinPass,
  markPrejoinPassed,
  prejoinReturnPath,
  prejoinRouteAction,
} from "#src/lib/prejoin-route.ts";

describe("prejoin routing", () => {
  test("requires device check unless the device setting or current prejoin grants entry", () => {
    expect(prejoinRouteAction("/s/space-1", "/s/space-1", false, false)).toBe("check");
    expect(prejoinRouteAction("/s/space-1", "/s/space-1", true, false)).toBe("allow");
    expect(prejoinRouteAction("/s/space-1", "/s/space-1", false, true)).toBe("allow");
  });

  test("keeps device check reachable and redirects past it only when skipped", () => {
    expect(prejoinRouteAction("/s/space-1/prejoin", "/s/space-1", false, false)).toBe("show");
    expect(prejoinRouteAction("/s/space-1/prejoin", "/s/space-1", true, false)).toBe("skip");
  });

  test("consumes a one-route pass once", () => {
    markPrejoinPassed("space-1", "/s/space-1?dm=user-1");
    expect(consumePrejoinPass("space-1", "/s/space-1?dm=user-1")).toBe(true);
    expect(consumePrejoinPass("space-1", "/s/space-1?dm=user-1")).toBe(false);
  });

  test("returns only a route inside the same space", () => {
    expect(prejoinReturnPath("?returnTo=%2Fs%2Fspace-1%3Fdm%3Duser-1", "/s/space-1")).toBe(
      "/s/space-1?dm=user-1",
    );
    expect(prejoinReturnPath("?returnTo=https%3A%2F%2Fexample.com%2Fs%2Fspace-1", "/s/space-1")).toBe(null);
    expect(prejoinReturnPath("?returnTo=https%3A%2F%2Fxom.invalid%2Fs%2Fspace-1", "/s/space-1")).toBe(null);
    expect(prejoinReturnPath("?returnTo=%2Fs%2Fspace-10", "/s/space-1")).toBe(null);
  });
});

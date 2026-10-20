import { describe, expect, test } from "bun:test";
import { safeRedirectPath } from "#src/index.ts";

describe("safeRedirectPath", () => {
  const origin = "http://web.test";
  test("rejects anything that could leave the web origin", () => {
    for (const bad of [
      "//evil.com",
      "/\\evil.com",
      "/%09/evil.com",
      "\t//evil.com",
      "https://evil.com",
      "http://web.test.evil.com/x",
      "javascript:alert(1)",
      "/ok\n//evil.com",
      "",
    ])
      expect(safeRedirectPath(bad, origin)).toBeNull();
    expect(safeRedirectPath(null, origin)).toBeNull();
  });
  test("keeps a normal path with query and hash", () => {
    expect(safeRedirectPath("/s/abc?x=1#y", origin)).toBe("/s/abc?x=1#y");
    expect(safeRedirectPath("http://web.test/s/abc", origin)).toBe("/s/abc");
  });
});

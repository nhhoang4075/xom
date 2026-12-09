import { describe, expect, test } from "bun:test";
import { parseAssetsUrl, worldAssetUrl } from "#src/assets/asset-url.ts";

describe("worldAssetUrl", () => {
  test("unset and empty base give the local path", () => {
    expect(worldAssetUrl("x.png")).toBe("/world/x.png");
    expect(worldAssetUrl("x.png", parseAssetsUrl(undefined))).toBe("/world/x.png");
    expect(worldAssetUrl("x.png", parseAssetsUrl(""))).toBe("/world/x.png");
  });

  test("a base gives the R2 url", () => {
    const base = parseAssetsUrl("https://cdn.example.test");
    expect(worldAssetUrl("x.png", base)).toBe("https://cdn.example.test/world/x.png");
    expect(worldAssetUrl("avatars/body/a.png", base)).toBe(
      "https://cdn.example.test/world/avatars/body/a.png",
    );
  });
});

describe("parseAssetsUrl", () => {
  test("a trailing slash is removed", () => {
    expect(parseAssetsUrl("https://cdn.example.test/")).toBe("https://cdn.example.test");
  });

  test("http is allowed only for localhost", () => {
    expect(parseAssetsUrl("http://localhost:9000")).toBe("http://localhost:9000");
    expect(() => parseAssetsUrl("http://cdn.example.test")).toThrow("https");
  });

  test("garbage, queries and other schemes are rejected", () => {
    expect(() => parseAssetsUrl("cdn.example.test")).toThrow("not a valid URL");
    expect(() => parseAssetsUrl("ftp://cdn.example.test")).toThrow("https");
    expect(() => parseAssetsUrl("https://cdn.example.test/?a=1")).toThrow("query");
  });
});

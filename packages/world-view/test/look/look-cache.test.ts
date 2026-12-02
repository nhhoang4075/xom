import { describe, expect, test } from "bun:test";
import type { Look } from "@xom/protocol";
import type { BakeSurface } from "#src/look/bake.ts";
import { DEFAULT_LOOK_KEY, LookCache } from "#src/look/look-cache.ts";
import { lookKey } from "#src/look/look-key.ts";
import { resolveLook } from "#src/look/resolve-look.ts";
import { SheetLibrary } from "#src/look/sheet-library.ts";
import { FakeCanvas, markedSheet, sheetImage, surfaceFactory } from "./fake-canvas.ts";

const BASE: Look = {
  body: "body_basic",
  skin: "skin_basic",
  eyes: "eyes_round",
  hair: "hair_short",
  top: "top_tee",
  bottom: "bottom_jeans",
  shoes: "shoes_sneakers",
  accessory: null,
};
const TOPS = ["top_tee", "top_shirt", "top_hoodie", "top_polo", "top_sweater"];

const withTop = (top: string): Look => ({ ...BASE, top });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(
  load: (file: string) => Promise<ReturnType<typeof sheetImage> | null> = async () =>
    sheetImage(markedSheet(1)),
) {
  const published: string[] = [];
  const retired: string[] = [];
  const reports: string[] = [];
  const cache = new LookCache({
    createSurface: surfaceFactory(),
    sheets: new SheetLibrary(load),
    publish: (key: string, _surface: BakeSurface) => published.push(key),
    retire: (key) => retired.push(key),
    report: (message) => reports.push(message),
  });
  const entry = (top: string) => {
    const resolved = resolveLook(withTop(top));
    return { key: lookKey(resolved), resolved };
  };
  return { cache, published, retired, reports, entry };
}

describe("LookCache", () => {
  test("the grey default look is published at once and is what a waiting look shows", () => {
    const { cache, published, entry } = setup();
    expect(published).toEqual([DEFAULT_LOOK_KEY]);
    const { key, resolved } = entry("top_tee");
    expect(cache.textureFor(key, resolved)).toBe(DEFAULT_LOOK_KEY);
  });

  test("at most 2 looks are baked per frame: five looks take three frames", async () => {
    const { cache, published, entry } = setup();
    for (const top of TOPS) {
      const { key, resolved } = entry(top);
      cache.textureFor(key, resolved);
    }
    await settle();
    const baked = () => published.length - 1;
    cache.step(0);
    expect(baked()).toBe(2);
    cache.step(16);
    expect(baked()).toBe(4);
    cache.step(32);
    expect(baked()).toBe(5);
  });

  test("a baked look is what textureFor returns", async () => {
    const { cache, entry } = setup();
    const { key, resolved } = entry("top_tee");
    cache.textureFor(key, resolved);
    await settle();
    cache.step(0);
    expect(cache.textureFor(key, resolved)).toBe(key);
  });

  test("a look still waiting for its sheets does not use the frame budget", async () => {
    const slowFiles = new Set(["top/top-tee.png"]);
    const { cache, published, entry } = setup((file) =>
      slowFiles.has(file) ? new Promise(() => {}) : Promise.resolve(sheetImage(markedSheet(1))),
    );
    for (const top of TOPS) {
      const { key, resolved } = entry(top);
      cache.textureFor(key, resolved);
    }
    await settle();
    cache.step(0);
    expect(published.length - 1).toBe(2);
    expect(published).not.toContain(entry("top_tee").key);
  });

  test("a look with a missing sheet stays on the grey default, is reported once and costs no budget", async () => {
    const { cache, published, reports, entry } = setup(async (file) =>
      file === "top/top-tee.png" ? null : sheetImage(markedSheet(1)),
    );
    for (const top of TOPS) {
      const { key, resolved } = entry(top);
      cache.textureFor(key, resolved);
    }
    await settle();
    cache.step(0);
    expect(published.length - 1).toBe(2);
    const tee = entry("top_tee");
    expect(cache.textureFor(tee.key, tee.resolved)).toBe(DEFAULT_LOOK_KEY);
    cache.step(16);
    cache.textureFor(tee.key, tee.resolved);
    expect(reports.filter((m) => m.includes("top/top-tee.png"))).toHaveLength(1);
  });

  test("a sheet of the wrong size makes the look fail and is reported", async () => {
    const { cache, published, reports, entry } = setup(async () => sheetImage(new FakeCanvas(96, 416)));
    const { key, resolved } = entry("top_tee");
    cache.textureFor(key, resolved);
    await settle();
    cache.step(0);
    expect(published).toEqual([DEFAULT_LOOK_KEY]);
    expect(reports[0]).toContain("expected 192x832");
  });

  test("a texture is removed 60 s after its last user let go, not before", async () => {
    const { cache, retired, entry } = setup();
    const { key, resolved } = entry("top_tee");
    cache.textureFor(key, resolved);
    await settle();
    cache.step(1000);
    cache.acquire(key);
    cache.acquire(key);
    cache.release(key, 5000);
    cache.step(5000 + 120_000);
    expect(retired).toEqual([]);
    cache.release(key, 200_000);
    expect(cache.refs(key)).toBe(0);
    cache.step(200_000 + 59_999);
    expect(retired).toEqual([]);
    cache.step(200_000 + 60_000);
    expect(retired).toEqual([key]);
  });

  test("after a texture is removed the same look is baked again on demand", async () => {
    const { cache, published, entry } = setup();
    const { key, resolved } = entry("top_tee");
    cache.textureFor(key, resolved);
    await settle();
    cache.step(0);
    cache.step(60_000);
    expect(cache.textureFor(key, resolved)).toBe(DEFAULT_LOOK_KEY);
    cache.step(60_016);
    expect(published.filter((k) => k === key)).toHaveLength(2);
  });

  test("the default look is never removed", async () => {
    const { cache, retired } = setup();
    cache.step(10 * 60_000);
    expect(retired).toEqual([]);
  });
});

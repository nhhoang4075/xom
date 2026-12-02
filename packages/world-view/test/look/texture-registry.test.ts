import { describe, expect, test } from "bun:test";
import { TEXTURE_IDLE_MS, TextureRegistry } from "#src/look/texture-registry.ts";

function registry() {
  const expired: string[] = [];
  return { expired, registry: new TextureRegistry(TEXTURE_IDLE_MS, (key) => expired.push(key)) };
}

describe("TextureRegistry (spec/13 §8: reference count, removed after 60 s unused)", () => {
  test("the idle limit is 60 seconds", () => {
    expect(TEXTURE_IDLE_MS).toBe(60_000);
  });
  test("a texture in use is never removed", () => {
    const { registry: r, expired } = registry();
    r.add("look:a", 0);
    r.acquire("look:a");
    expect(r.sweep(10 * 60_000)).toEqual([]);
    expect(expired).toEqual([]);
  });
  test("two users share the texture: it is idle only when both released it", () => {
    const { registry: r } = registry();
    r.add("look:a", 0);
    r.acquire("look:a");
    r.acquire("look:a");
    expect(r.refs("look:a")).toBe(2);
    r.release("look:a", 1000);
    expect(r.sweep(1000 + 60_000)).toEqual([]);
    r.release("look:a", 2000);
    expect(r.refs("look:a")).toBe(0);
    expect(r.sweep(2000 + 59_999)).toEqual([]);
    expect(r.sweep(2000 + 60_000)).toEqual(["look:a"]);
  });
  test("acquiring again before the 60 s end keeps the texture and restarts the count", () => {
    const { registry: r } = registry();
    r.add("look:a", 0);
    r.acquire("look:a");
    r.release("look:a", 1000);
    r.acquire("look:a");
    expect(r.sweep(1000 + 120_000)).toEqual([]);
    r.release("look:a", 200_000);
    expect(r.sweep(200_000 + 59_999)).toEqual([]);
    expect(r.sweep(200_000 + 60_000)).toEqual(["look:a"]);
  });
  test("a texture nobody took is removed 60 s after it was added", () => {
    const { registry: r } = registry();
    r.add("look:a", 5000);
    expect(r.sweep(5000 + 59_999)).toEqual([]);
    expect(r.sweep(5000 + 60_000)).toEqual(["look:a"]);
  });
  test("an expired texture is reported once and forgotten", () => {
    const { registry: r, expired } = registry();
    r.add("look:a", 0);
    r.sweep(60_000);
    r.sweep(120_000);
    expect(expired).toEqual(["look:a"]);
    expect(r.has("look:a")).toBe(false);
  });
  test("releasing more than acquired does not go below zero", () => {
    const { registry: r } = registry();
    r.add("look:a", 0);
    r.release("look:a", 1);
    r.acquire("look:a");
    expect(r.refs("look:a")).toBe(1);
  });
});

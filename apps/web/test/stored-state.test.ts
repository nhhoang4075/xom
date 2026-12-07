import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { z } from "zod";
import { createStoredState } from "#src/lib/stored-state.ts";

const Schema = z.object({ n: z.number() });

function fakeStorage(fail = false): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (fail) throw new Error("full");
      data.set(k, v);
    },
  } as unknown as Storage;
}

const g = globalThis as { window?: unknown };

describe("createStoredState", () => {
  beforeEach(() => {
    g.window = { localStorage: fakeStorage(), addEventListener() {}, removeEventListener() {} };
  });
  afterEach(() => {
    g.window = undefined;
  });

  test("returns the fallback first, then what was saved", () => {
    const s = createStoredState({ key: "xom:t1", schema: Schema, fallback: { n: 1 } });
    expect(s.get()).toEqual({ n: 1 });
    s.set({ n: 2 });
    expect(s.get()).toEqual({ n: 2 });
  });

  test("a broken or wrong-shaped value falls back", () => {
    (g.window as { localStorage: Storage }).localStorage.setItem("xom:t2", "{not json");
    const a = createStoredState({ key: "xom:t2", schema: Schema, fallback: { n: 7 } });
    expect(a.get()).toEqual({ n: 7 });
    (g.window as { localStorage: Storage }).localStorage.setItem("xom:t3", JSON.stringify({ n: "x" }));
    const b = createStoredState({ key: "xom:t3", schema: Schema, fallback: { n: 8 } });
    expect(b.get()).toEqual({ n: 8 });
  });

  test("a blocked write behaves like ordinary state and notifies", () => {
    g.window = { localStorage: fakeStorage(true), addEventListener() {}, removeEventListener() {} };
    const s = createStoredState({ key: "xom:t4", schema: Schema, fallback: { n: 0 } });
    let calls = 0;
    s.subscribe(() => {
      calls += 1;
    });
    s.set({ n: 5 });
    expect(s.get()).toEqual({ n: 5 });
    expect(calls).toBe(1);
  });

  test("two stores on one key see each other's writes", () => {
    const a = createStoredState({ key: "xom:t5", schema: Schema, fallback: { n: 0 } });
    const b = createStoredState({ key: "xom:t5", schema: Schema, fallback: { n: 0 } });
    let seen = 0;
    b.subscribe(() => {
      seen += 1;
    });
    a.set({ n: 3 });
    expect(seen).toBe(1);
    expect(b.get()).toEqual({ n: 3 });
  });
});

import { describe, expect, test } from "bun:test";
import { BAKES_PER_FRAME, type BakeOutcome, BakeQueue } from "#src/look/bake-queue.ts";

describe("BakeQueue (spec/13 §8: at most 2 looks per frame)", () => {
  test("the budget is 2 bakes per frame", () => {
    expect(BAKES_PER_FRAME).toBe(2);
  });
  test("five waiting looks are baked 2, 2 and 1 over three frames, oldest first", () => {
    const queue = new BakeQueue<null>();
    for (const key of ["a", "b", "c", "d", "e"]) queue.enqueue(key, null);
    const frame = () => queue.drain(() => "baked");
    expect(frame()).toEqual(["a", "b"]);
    expect(frame()).toEqual(["c", "d"]);
    expect(frame()).toEqual(["e"]);
    expect(frame()).toEqual([]);
  });
  test("a look that waits for its sheets stays queued and does not use the budget", () => {
    const queue = new BakeQueue<null>();
    for (const key of ["a", "b", "c", "d"]) queue.enqueue(key, null);
    const outcome = (key: string): BakeOutcome => (key === "a" ? "waiting" : "baked");
    expect(queue.drain(outcome)).toEqual(["b", "c"]);
    expect(queue.has("a")).toBe(true);
    expect(queue.drain((key) => (key === "a" ? "baked" : "baked"))).toEqual(["a", "d"]);
  });
  test("a failed look leaves the queue without using the budget", () => {
    const queue = new BakeQueue<null>();
    for (const key of ["a", "b", "c"]) queue.enqueue(key, null);
    expect(queue.drain((key) => (key === "a" ? "failed" : "baked"))).toEqual(["a", "b", "c"]);
    expect(queue.size).toBe(0);
  });
  test("a key queued twice is queued once", () => {
    const queue = new BakeQueue<number>();
    queue.enqueue("a", 1);
    queue.enqueue("a", 2);
    expect(queue.size).toBe(1);
    const seen: number[] = [];
    queue.drain((_, payload) => {
      seen.push(payload);
      return "baked";
    });
    expect(seen).toEqual([1]);
  });
});

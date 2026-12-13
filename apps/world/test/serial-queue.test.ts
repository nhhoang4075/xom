import { describe, expect, test } from "bun:test";
import { createSerialQueue } from "#src/serial-queue.ts";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("serial queue", () => {
  test("runs tasks of one key one after another in the order they were added", async () => {
    const queue = createSerialQueue();
    const events: string[] = [];
    void queue.run("a", async () => {
      events.push("a1 start");
      await sleep(20);
      events.push("a1 end");
    });
    void queue.run("a", async () => {
      events.push("a2 start");
    });
    await queue.idle();
    expect(events).toEqual(["a1 start", "a1 end", "a2 start"]);
  });

  test("tasks of different keys run at the same time", async () => {
    const queue = createSerialQueue();
    const events: string[] = [];
    void queue.run("a", async () => {
      events.push("a start");
      await sleep(20);
      events.push("a end");
    });
    void queue.run("b", async () => {
      events.push("b start");
    });
    await queue.idle();
    expect(events).toEqual(["a start", "b start", "a end"]);
  });

  test("a failing task rejects its own promise and does not block the next one", async () => {
    const queue = createSerialQueue();
    const failed = queue.run("a", async () => {
      throw new Error("boom");
    });
    const next = queue.run("a", async () => {});
    await expect(failed).rejects.toThrow("boom");
    await expect(next).resolves.toBeUndefined();
    await queue.idle();
  });
});

import { describe, expect, test } from "bun:test";
import {
  clearIdempotency,
  completeIdempotency,
  reserveIdempotency,
} from "#src/index.ts";
import { makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

describe("idempotency services", () => {
  const { deps, codeOf } = useServices("idem");

  test("reserve, complete and replay stored response", async () => {
    const userId = await makeUser(deps.db, "user_idem_1");
    const key = "key-idem-test-1";
    const body = { name: "Xóm thử", templateKey: "village" };

    // 1st request reserves
    const r1 = await reserveIdempotency({
      db: deps.db,
      userId,
      key,
      operationId: "createSpace",
      body,
    });
    expect(r1).toBeNull();

    // Complete operation
    await completeIdempotency(deps.db, userId, key, 201, { id: "space-123" });

    // 2nd request with same key and body: replays response
    const r2 = await reserveIdempotency({
      db: deps.db,
      userId,
      key,
      operationId: "createSpace",
      body,
    });
    expect(r2).toEqual({
      statusCode: 201,
      response: { id: "space-123" },
    });

    // Same key, different body -> 409 idempotency_conflict
    expect(
      await codeOf(
        reserveIdempotency({
          db: deps.db,
          userId,
          key,
          operationId: "createSpace",
          body: { name: "Khác", templateKey: "village" },
        }),
      ),
    ).toBe("idempotency_conflict");

    // Same key, different operationId -> 409 idempotency_conflict
    expect(
      await codeOf(
        reserveIdempotency({
          db: deps.db,
          userId,
          key,
          operationId: "createMeetup",
          body,
        }),
      ),
    ).toBe("idempotency_conflict");
  });

  test("clearIdempotency allows retry on error", async () => {
    const userId = await makeUser(deps.db, "user_idem_2");
    const key = "key-idem-test-2";
    const body = { name: "Xóm lỗi" };

    await reserveIdempotency({
      db: deps.db,
      userId,
      key,
      operationId: "createSpace",
      body,
    });

    // Simulating error: clearing
    await clearIdempotency(deps.db, userId, key);

    // Can reserve again
    const retry = await reserveIdempotency({
      db: deps.db,
      userId,
      key,
      operationId: "createSpace",
      body,
    });
    expect(retry).toBeNull();
  });

  test("parallel concurrent reservation: second waits and replays", async () => {
    const userId = await makeUser(deps.db, "user_idem_3");
    const key = "key-idem-test-3";
    const body = { name: "Song song" };

    // Request 1 reserves
    const p1 = reserveIdempotency({
      db: deps.db,
      userId,
      key,
      operationId: "createSpace",
      body,
    });

    // Request 2 reserves concurrently
    const p2 = reserveIdempotency({
      db: deps.db,
      userId,
      key,
      operationId: "createSpace",
      body,
    });

    const [r1] = await Promise.all([p1]);
    expect(r1).toBeNull();

    // While p2 is waiting, complete the operation after 200ms
    setTimeout(async () => {
      await completeIdempotency(deps.db, userId, key, 201, { id: "space-concurrent" });
    }, 200);

    const r2 = await p2;
    expect(r2).toEqual({
      statusCode: 201,
      response: { id: "space-concurrent" },
    });
  });
});

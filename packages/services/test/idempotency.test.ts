import { describe, expect, test } from "bun:test";
import { schema } from "@xom/db";
import { and, eq } from "drizzle-orm";
import { completeIdempotency, reserveIdempotency } from "#src/index.ts";
import { makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

describe("idempotency services", () => {
  const { deps, codeOf } = useServices("idem");

  test("reserve and complete atomically, then replay or reject a conflicting request", async () => {
    const userId = await makeUser(deps.db, "user_idem_1");
    const key = "key-idem-test-1";
    const body = { name: "Xóm thử", templateKey: "village" };

    const first = await deps.db.transaction(async (tx) => {
      const reserved = await reserveIdempotency({ db: tx, userId, key, operationId: "createSpace", body });
      expect(reserved).toBeNull();
      await completeIdempotency(tx, userId, key, 201, { id: "space-123" });
    });
    expect(first).toBeUndefined();

    const replay = await deps.db.transaction((tx) =>
      reserveIdempotency({ db: tx, userId, key, operationId: "createSpace", body }),
    );
    expect(replay).toEqual({ statusCode: 201, response: { id: "space-123" } });

    expect(
      await codeOf(
        deps.db.transaction((tx) =>
          reserveIdempotency({
            db: tx,
            userId,
            key,
            operationId: "createSpace",
            body: { name: "Khác", templateKey: "village" },
          }),
        ),
      ),
    ).toBe("idempotency_conflict");

    expect(
      await codeOf(
        deps.db.transaction((tx) =>
          reserveIdempotency({ db: tx, userId, key, operationId: "createMeetup", body }),
        ),
      ),
    ).toBe("idempotency_conflict");
  });

  test("business writes and a failed response write roll back together", async () => {
    const userId = await makeUser(deps.db, "user_idem_rollback");
    const key = "key-idem-rollback";
    const spaceId = Bun.randomUUIDv7();

    await expect(
      deps.db.transaction(async (tx) => {
        await reserveIdempotency({
          db: tx,
          userId,
          key,
          operationId: "createSpace",
          body: { name: "Xóm rollback", templateKey: "team_office" },
        });
        await tx
          .insert(schema.spaces)
          .values({ id: spaceId, name: "Xóm rollback", templateKey: "team_office", createdBy: userId });
        await completeIdempotency(tx, userId, key, 201, { invalidJson: 1n });
      }),
    ).rejects.toThrow();

    const [space] = await deps.db.select().from(schema.spaces).where(eq(schema.spaces.id, spaceId));
    const [reservation] = await deps.db
      .select()
      .from(schema.idempotencyKeys)
      .where(and(eq(schema.idempotencyKeys.userId, userId), eq(schema.idempotencyKeys.key, key)));
    expect(space).toBeUndefined();
    expect(reservation).toBeUndefined();
  });

  test("concurrent requests wait for the transaction and replay its committed response", async () => {
    const userId = await makeUser(deps.db, "user_idem_3");
    const key = "key-idem-test-3";
    const body = { name: "Song song" };
    let markReserved!: () => void;
    let releaseFirst!: () => void;
    const reserved = new Promise<void>((resolve) => {
      markReserved = resolve;
    });
    const holdFirst = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = deps.db.transaction(async (tx) => {
      expect(await reserveIdempotency({ db: tx, userId, key, operationId: "createSpace", body })).toBeNull();
      markReserved();
      await holdFirst;
      await completeIdempotency(tx, userId, key, 201, { id: "space-concurrent" });
    });
    await reserved;

    let secondFinished = false;
    const second = deps.db.transaction(async (tx) => {
      const result = await reserveIdempotency({ db: tx, userId, key, operationId: "createSpace", body });
      secondFinished = true;
      return result;
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(secondFinished).toBe(false);

    releaseFirst();
    await first;
    expect(await second).toEqual({ statusCode: 201, response: { id: "space-concurrent" } });
    expect(secondFinished).toBe(true);
  });
});

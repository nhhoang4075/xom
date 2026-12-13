import { expect, test } from "bun:test";
import { MemoryEventBus, RedisEventBus, SharedRedis } from "@xom/adapters";
import type { EventBusPublishOptions } from "@xom/core/ports/event-bus";
import { schema } from "@xom/db";
import { type BusEvent, parseStreamFields } from "@xom/protocol/bus";
import { eq } from "drizzle-orm";
import {
  adjustWallet,
  contributeToFund,
  getFund,
  grantReward,
  publishSpaceLevelChanges,
  publishWalletChanges,
} from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("fund_publication");
const { walletChanges, wallets } = schema;

test("fund publication survives rollback, lost acknowledgements and restart", async () => {
  const owner = await makeUser(deps.db, "publication_owner");
  const spaceId = await makeSpace(deps.db, owner);
  await adjustWallet(deps, {
    owner: { userId: owner },
    currency: "coin",
    delta: 12_000,
    idempotencyKey: "publication-seed",
  });

  const bus = new MemoryEventBus();
  const events: BusEvent[] = [];
  const failures: string[] = [];
  const subscription = await bus.subscribe({ group: "test", consumer: "test" }, async (event) => {
    events.push(event);
  });
  const publisher = {
    db: deps.db,
    eventBus: bus,
    logger: {
      info() {},
      warn() {},
      error(message: string) {
        failures.push(message);
      },
    },
  };
  const input = { amount: 1499, idempotencyKey: "publication-manual" };
  try {
    await expect(
      deps.db.transaction(async (tx) => {
        await contributeToFund({ db: tx }, owner, spaceId, input);
        await publishWalletChanges(publisher);
        await publishSpaceLevelChanges(publisher);
        expect(events).toHaveLength(0);
        throw new Error("roll back the HTTP transaction");
      }),
    ).rejects.toThrow("roll back the HTTP transaction");
    expect(await deps.db.select().from(walletChanges)).toHaveLength(0);
    expect((await getFund(deps, owner, spaceId)).totalContributed).toBe(0);

    await contributeToFund(deps, owner, spaceId, input);
    await Promise.all([
      contributeToFund(deps, owner, spaceId, { amount: 1, idempotencyKey: "publication-threshold" }),
      grantReward(deps, {
        userId: owner,
        spaceId,
        coins: 5,
        xp: 5,
        reason: "quest",
        idempotencyKey: "publication-share",
      }),
    ]);

    const attemptedIds: string[] = [];
    const interrupted = {
      ...publisher,
      eventBus: {
        subscribe: bus.subscribe.bind(bus),
        async publish(event: BusEvent) {
          attemptedIds.push(event.busEventId);
          await bus.publish(event, { deduplicate: true });
          throw new Error("connection lost after append");
        },
      },
    };
    await publishWalletChanges(interrupted);
    await publishSpaceLevelChanges(interrupted);
    expect(failures).toHaveLength(5);
    expect(await deps.db.select().from(walletChanges)).toHaveLength(4);
    expect(attemptedIds).toHaveLength(5);

    await contributeToFund(deps, owner, spaceId, { amount: 3499, idempotencyKey: "publication-level-three" });
    await Promise.all([publishWalletChanges(publisher), publishWalletChanges(publisher)]);
    await Promise.all([publishSpaceLevelChanges(publisher), publishSpaceLevelChanges(publisher)]);
    await publishWalletChanges(publisher);
    await publishSpaceLevelChanges(publisher);
    await subscription.stop();

    expect(await deps.db.select().from(walletChanges)).toHaveLength(0);
    const walletEvents = events.filter((event) => event.type === "wallet.changed");
    const levelEvents = events.filter((event) => event.type === "space.level_changed");
    expect(walletEvents).toHaveLength(6);
    expect(levelEvents.map((event) => event.data.spaceLevel)).toEqual([2, 3]);
    expect(new Set(events.map((event) => event.busEventId)).size).toBe(8);
    expect(events.every((event) => event.spaceId === spaceId)).toBe(true);
    expect((await getFund(deps, owner, spaceId)).totalContributed).toBe(5000);
  } finally {
    await subscription.stop();
  }
});

const redisUrl = process.env.TEST_REDIS_URL;

test.skipIf(!redisUrl)(
  "two API and two worker publishers share Redis without duplicating fund events",
  async () => {
    const owner = await makeUser(deps.db, "publication_replicas");
    const spaceId = await makeSpace(deps.db, owner);
    await adjustWallet(deps, {
      owner: { userId: owner },
      currency: "coin",
      delta: 5000,
      idempotencyKey: `replicas-seed-${spaceId}`,
    });
    await contributeToFund(deps, owner, spaceId, { amount: 1500, idempotencyKey: "replicas-level-two" });

    const stream = `test:fund-publication:${spaceId}`;
    const redis = [new SharedRedis(redisUrl!), new SharedRedis(redisUrl!)];
    const buses = redis.map((connection) => new RedisEventBus(connection, { stream }));
    const attempted = new Set<string>();
    const failures: string[] = [];
    const logger = {
      info() {},
      warn() {},
      error(message: string) {
        failures.push(message);
      },
    };
    const suspend = Promise.withResolvers<void>();
    const ready = Promise.withResolvers<void>();
    let sameBatchAttempts = 0;
    const competing = buses.map((bus, index) => ({
      db: deps.db,
      logger,
      eventBus: {
        subscribe: bus.subscribe.bind(bus),
        async publish(event: BusEvent, options?: EventBusPublishOptions) {
          attempted.add(event.busEventId);
          if (++sameBatchAttempts === 6) ready.resolve();
          await suspend.promise;
          await bus.publish(event, options);
          if (index === 0) throw new Error("connection lost after append");
        },
      },
    }));
    const polling = Promise.all(
      competing.flatMap((publisher) => [
        publishWalletChanges(publisher),
        publishSpaceLevelChanges(publisher),
      ]),
    );
    const timeout = setTimeout(
      () => ready.reject(new Error("publishers did not read the same batch")),
      2_000,
    );
    try {
      await ready.promise;
      await contributeToFund(deps, owner, spaceId, { amount: 3500, idempotencyKey: "replicas-level-three" });
      suspend.resolve();
      await polling;
      expect(failures).toHaveLength(3);
      expect(await redis[0]!.client.xlen(stream)).toBe(3);
      expect(await deps.db.select().from(walletChanges)).toHaveLength(2);
      const [fund] = await deps.db.select().from(wallets).where(eq(wallets.spaceId, spaceId));
      expect(fund?.pendingSpaceLevels?.map(({ spaceLevel }) => spaceLevel)).toEqual([3]);

      const restarted = buses.map((bus) => ({
        db: deps.db,
        logger,
        eventBus: {
          subscribe: bus.subscribe.bind(bus),
          publish(event: BusEvent, options?: EventBusPublishOptions) {
            attempted.add(event.busEventId);
            return bus.publish(event, options);
          },
        },
      }));
      await Promise.all(
        restarted.flatMap((publisher) => [
          publishWalletChanges(publisher),
          publishSpaceLevelChanges(publisher),
        ]),
      );
      const rows = await redis[0]!.client.xrange(stream, "-", "+");
      const events = rows.map(([, fields]) => parseStreamFields({ payload: fields[3] ?? "" }));
      expect(events.filter((event) => event?.type === "wallet.changed")).toHaveLength(4);
      expect(
        events.flatMap((event) => (event?.type === "space.level_changed" ? [event.data.spaceLevel] : [])),
      ).toEqual([2, 3]);
      expect(events).toHaveLength(6);
      expect(new Set(events.map((event) => event?.busEventId)).size).toBe(6);
      expect(await deps.db.select().from(walletChanges)).toHaveLength(0);
      const [settled] = await deps.db.select().from(wallets).where(eq(wallets.spaceId, spaceId));
      expect(settled?.pendingSpaceLevels).toBeNull();
    } finally {
      clearTimeout(timeout);
      suspend.resolve();
      await polling;
      await redis[0]!.client.del(stream, ...Array.from(attempted, (id) => `${stream}:published:${id}`));
      await Promise.all(redis.map((connection) => connection.close()));
    }
  },
);

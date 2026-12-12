import { expect, test } from "bun:test";
import { MemoryEventBus } from "@xom/adapters";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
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
const { walletChanges } = schema;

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

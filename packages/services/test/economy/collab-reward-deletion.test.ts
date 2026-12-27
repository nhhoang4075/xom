import { expect, spyOn, test } from "bun:test";
import { FakeClock, MemoryEventBus, MemoryRewardCapStore } from "@xom/adapters";
import { DAY_MS, GATHERING_CHECK_WINDOW_MS, MINUTE_MS, rewardIdempotencyKey } from "@xom/core/rules";
import { boardDocName } from "@xom/core/rules/collab-doc-name";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { eq } from "drizzle-orm";
import {
  deleteBoardPage,
  deleteBoardState,
  publishPendingCollabContributions,
  rewardCollabContribution,
  rewardGatheringContributions,
  saveCollabDocState,
} from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("economy_collab_reward_deletion");
const atMs = Date.parse("2026-12-10T10:00:00Z");

async function seedDeletedContribution(label: string) {
  const userId = await makeUser(deps.db, label);
  const spaceId = await makeSpace(deps.db, userId);
  await deps.db
    .update(schema.users)
    .set({ createdAt: new Date(atMs - 10 * DAY_MS) })
    .where(eq(schema.users.id, userId));
  const zoneId = deps.ids.uuid();
  await deps.db
    .insert(schema.zones)
    .values({ id: zoneId, spaceId, zoneKey: label.replaceAll("_", "-"), name: "Gathering" });
  const endedAt = atMs - 3 * MINUTE_MS;
  const startedAt = endedAt - 35 * MINUTE_MS;
  const gathering = { gatheringId: deps.ids.uuid(), spaceId, zoneId, startedAt, endedAt };
  await deps.db.insert(schema.gatherings).values({
    id: gathering.gatheringId,
    spaceId,
    zoneId,
    startedAt: new Date(startedAt),
    endedAt: new Date(endedAt),
    peakMembers: 3,
  });
  await deps.db
    .insert(schema.items)
    .values({
      itemKey: "whiteboard",
      kind: "furniture",
      function: "whiteboard",
      name: "Board",
      footprintW: 1,
      footprintH: 1,
    })
    .onConflictDoNothing();
  const boardPageId = deps.ids.uuid();
  const boardItemId = deps.ids.uuid();
  await deps.db.insert(schema.boardPages).values({ id: boardPageId, spaceId, name: "Reward page" });
  await deps.db.insert(schema.spaceItems).values({
    id: boardItemId,
    spaceId,
    zoneId,
    itemKey: "whiteboard",
    tx: 1,
    ty: 1,
    boardPageId,
  });
  const collabDocName = boardDocName(spaceId, boardPageId);
  const sourceBusEventId = deps.ids.uuid();
  await saveCollabDocState(deps, {
    name: collabDocName,
    state: Uint8Array.of(1),
    contributions: [
      {
        busEventId: sourceBusEventId,
        userId,
        updates: Array.from({ length: 20 }, () => ({
          id: deps.ids.uuid(),
          updatedAt: new Date(startedAt + MINUTE_MS),
        })),
      },
    ],
  });
  return { userId, spaceId, zoneId, gathering, boardPageId, collabDocName, sourceBusEventId };
}

async function recoverDeletedContribution(path: "bus_event" | "gathering") {
  const { db } = deps;
  const { userId, spaceId, zoneId, gathering, boardPageId, collabDocName, sourceBusEventId } =
    await seedDeletedContribution(`deleted_${path}`);
  const recoveryClock = new FakeClock(new Date(atMs));
  const capStore = new MemoryRewardCapStore(recoveryClock);
  const eventBus = new MemoryEventBus();
  const engineDeps = { ...deps, clock: recoveryClock, capStore, eventBus };
  await publishPendingCollabContributions(engineDeps);
  const contribution = { spaceId, zoneId, userId, sourceBusEventId };
  const recover = () =>
    path === "bus_event"
      ? rewardCollabContribution(engineDeps, contribution)
      : rewardGatheringContributions(engineDeps, gathering);
  const idempotencyKey = rewardIdempotencyKey("collab_contribution", gathering.gatheringId, userId);
  const reserve = spyOn(capStore, "reserve");
  const interrupted = spyOn(db, "transaction").mockRejectedValueOnce(
    new Error("ledger transaction interrupted"),
  );
  try {
    await expect(recover()).rejects.toThrow("ledger transaction interrupted");
  } finally {
    interrupted.mockRestore();
  }
  expect(await capStore.readReceipt(`cap:${idempotencyKey}:receipt`)).toBe(5);
  expect(reserve).toHaveBeenCalledTimes(1);

  const reservation = reserve.mock.calls[0]?.[0];
  if (!reservation) throw new Error("Contribution cap reservation missing");
  const counterKeys = [
    reservation.count?.key,
    reservation.coins?.key,
    reservation.count?.retained?.key,
    reservation.coins?.retained?.key,
  ].filter((key): key is string => key !== undefined);

  const removeDrawing = spyOn(deps.collab, "deleteBoardDocument").mockImplementation(async (input) => {
    await deleteBoardState(deps, input);
  });
  try {
    await deleteBoardPage(deps, userId, boardPageId);
  } finally {
    removeDrawing.mockRestore();
  }

  expect(await db.select().from(schema.boardPages).where(eq(schema.boardPages.id, boardPageId))).toEqual([]);
  expect(await db.select().from(schema.collabDocs).where(eq(schema.collabDocs.name, collabDocName))).toEqual(
    [],
  );
  const evidence = await db
    .select()
    .from(schema.collabRewardUpdates)
    .where(eq(schema.collabRewardUpdates.collabDocName, collabDocName));
  expect(evidence).toHaveLength(20);
  expect(evidence.every((row) => row.busEventId === sourceBusEventId)).toBe(true);

  const published: BusEvent[] = [];
  let countersBeforeRecovery: number[] = [];
  const rewardEventsDelivered = Promise.withResolvers<void>();
  const publish = spyOn(eventBus, "publish");
  const subscription = await eventBus.subscribe(
    { group: `deleted-${path}`, consumer: "test", types: ["reward.granted", "wallet.changed"] },
    async (event) => {
      published.push(event);
      if (published.length === 4) rewardEventsDelivered.resolve();
    },
  );
  try {
    recoveryClock.set(new Date(gathering.endedAt + GATHERING_CHECK_WINDOW_MS));
    countersBeforeRecovery = await Promise.all(counterKeys.map((key) => capStore.get(key)));
    await recover();
    await rewardEventsDelivered.promise;
    await rewardCollabContribution(engineDeps, contribution);
    await rewardGatheringContributions(engineDeps, gathering);
    await rewardCollabContribution(engineDeps, contribution);
    await rewardGatheringContributions(engineDeps, gathering);
    await Bun.sleep(20);
  } finally {
    await subscription.stop();
  }

  expect(reserve).toHaveBeenCalledTimes(1);
  expect(await Promise.all(counterKeys.map((key) => capStore.get(key)))).toEqual(countersBeforeRecovery);
  expect(await capStore.readReceipt(`cap:${idempotencyKey}:receipt`)).toBe(5);
  const ledgerEntries = await db
    .select({
      idempotencyKey: schema.ledgerEntries.idempotencyKey,
      delta: schema.ledgerEntries.delta,
      ownerKind: schema.wallets.ownerKind,
      currency: schema.wallets.currency,
    })
    .from(schema.ledgerEntries)
    .innerJoin(schema.wallets, eq(schema.wallets.id, schema.ledgerEntries.walletId))
    .where(eq(schema.ledgerEntries.refId, gathering.gatheringId));
  expect(
    ledgerEntries
      .map(({ idempotencyKey: key, delta, ownerKind, currency }) => [key, delta, ownerKind, currency])
      .sort(),
  ).toEqual(
    [
      [`${idempotencyKey}:fund`, 1, "space", "coin"],
      [`${idempotencyKey}:user`, 4, "user", "coin"],
      [`${idempotencyKey}:xp`, 5, "user", "xp"],
    ].sort(),
  );
  expect(published).toHaveLength(4);
  expect(new Set(published.map(({ busEventId }) => busEventId)).size).toBe(4);
  expect(published.filter(({ type }) => type === "reward.granted")).toHaveLength(1);
  expect(published.filter(({ type }) => type === "wallet.changed")).toHaveLength(3);
  const rewardPublishCalls = publish.mock.calls.filter(
    ([event]) => event.type === "reward.granted" || event.type === "wallet.changed",
  );
  expect(rewardPublishCalls).toHaveLength(20);
  expect(rewardPublishCalls.every(([, options]) => options?.deduplicate === true)).toBe(true);
  expect(new Set(rewardPublishCalls.map(([event]) => event.busEventId)).size).toBe(4);
}

test("BusEvent redelivery recovers a retained whiteboard reward after page deletion", async () => {
  await recoverDeletedContribution("bus_event");
});

test("gathering closure recovers a retained whiteboard reward after page deletion", async () => {
  await recoverDeletedContribution("gathering");
});

test("an eligible contribution without a receipt is not admitted after the five-day deadline", async () => {
  const { userId, spaceId, zoneId, gathering, sourceBusEventId } =
    await seedDeletedContribution("expired_without_receipt");
  const recoveryClock = new FakeClock(new Date(gathering.endedAt + GATHERING_CHECK_WINDOW_MS));
  const capStore = new MemoryRewardCapStore(recoveryClock);
  const engineDeps = { ...deps, clock: recoveryClock, capStore, eventBus: new MemoryEventBus() };
  const reserve = spyOn(capStore, "reserve");
  const idempotencyKey = rewardIdempotencyKey("collab_contribution", gathering.gatheringId, userId);

  await publishPendingCollabContributions(engineDeps);
  await rewardCollabContribution(engineDeps, { spaceId, zoneId, userId, sourceBusEventId });

  expect(reserve).not.toHaveBeenCalled();
  expect(await capStore.readReceipt(`cap:${idempotencyKey}:receipt`)).toBeNull();
  expect(
    await deps.db
      .select()
      .from(schema.ledgerEntries)
      .where(eq(schema.ledgerEntries.refId, gathering.gatheringId)),
  ).toEqual([]);
});

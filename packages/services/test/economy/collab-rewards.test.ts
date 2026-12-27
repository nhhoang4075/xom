import { expect, spyOn, test } from "bun:test";
import { FakeClock, MemoryRewardCapStore } from "@xom/adapters";
import { DAY_MS, MINUTE_MS, rewardIdempotencyKey } from "@xom/core/rules";
import { boardDocName } from "@xom/core/rules/collab-doc-name";
import { schema } from "@xom/db";
import { and, eq } from "drizzle-orm";
import {
  publishPendingCollabContributions,
  rewardCollabContribution,
  rewardGatheringContributions,
  saveCollabDocState,
} from "#src/index.ts";
import { attachBoardPage, makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock } = useServices("economy_collab_rewards");

test("the twentieth saved edit qualifies across batches only in the gathering's zone and interval", async () => {
  const userId = await makeUser(deps.db, "collab_editor");
  const guestId = await makeUser(deps.db, "collab_guest");
  const spaceId = await makeSpace(deps.db, userId);
  await deps.db.insert(schema.spaceMembers).values({ spaceId, userId: guestId, role: "guest" });
  const [zone, otherZone] = await deps.db
    .insert(schema.zones)
    .values([
      { spaceId, zoneKey: "gathering-zone", name: "Gathering zone", mode: "talk", privacy: "open" },
      { spaceId, zoneKey: "other-zone", name: "Other zone", mode: "talk", privacy: "open" },
    ])
    .returning();
  const zoneId = zone!.id;
  const gathering = {
    gatheringId: deps.ids.uuid(),
    spaceId,
    zoneId,
    startedAt: clock.now().getTime() - 60 * MINUTE_MS,
    endedAt: clock.now().getTime() - 20 * MINUTE_MS,
  };

  await deps.db.insert(schema.gatherings).values({
    id: gathering.gatheringId,
    spaceId,
    zoneId,
    startedAt: new Date(gathering.startedAt),
    endedAt: new Date(gathering.endedAt),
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
  const [board, otherBoard] = await deps.db
    .insert(schema.spaceItems)
    .values([
      { spaceId, zoneId, itemKey: "whiteboard", tx: 1, ty: 1 },
      { spaceId, zoneId: otherZone!.id, itemKey: "whiteboard", tx: 2, ty: 2 },
    ])
    .returning();
  const name = boardDocName(spaceId, await attachBoardPage(deps.db, spaceId, board!.id));
  const otherName = boardDocName(spaceId, await attachBoardPage(deps.db, spaceId, otherBoard!.id));
  const within = new Date(gathering.startedAt + MINUTE_MS);
  const outside = new Date(gathering.endedAt + 1);
  const engineDeps = { ...deps, capStore: new MemoryRewardCapStore(clock) };

  function batch(editorId: string, count: number, updatedAt: Date) {
    return {
      busEventId: deps.ids.uuid(),
      userId: editorId,
      updates: Array.from({ length: count }, () => ({ id: deps.ids.uuid(), updatedAt })),
    };
  }

  const first = batch(userId, 10, within);
  const second = batch(userId, 9, within);
  await saveCollabDocState(deps, { name, state: Uint8Array.of(1), contributions: [first] });
  await saveCollabDocState(deps, {
    name,
    state: Uint8Array.of(2),
    contributions: [second, batch(userId, 1, outside), batch(guestId, 20, within)],
  });
  await saveCollabDocState(deps, {
    name: otherName,
    state: Uint8Array.of(1),
    contributions: [batch(userId, 1, within)],
  });
  await rewardGatheringContributions(engineDeps, gathering);
  await rewardCollabContribution(engineDeps, {
    spaceId,
    zoneId,
    userId,
    sourceBusEventId: second.busEventId,
  });
  expect(await deps.db.select().from(schema.ledgerEntries)).toEqual([]);

  const late = batch(userId, 1, within);
  await saveCollabDocState(deps, { name, state: Uint8Array.of(3), contributions: [late] });
  await saveCollabDocState(deps, { name, state: Uint8Array.of(3), contributions: [late] });
  await publishPendingCollabContributions(deps);
  const hint = { spaceId, zoneId, userId, sourceBusEventId: late.busEventId };
  await rewardCollabContribution(engineDeps, hint);
  await rewardCollabContribution(engineDeps, hint);
  await rewardGatheringContributions(engineDeps, gathering);

  const key = rewardIdempotencyKey("collab_contribution", gathering.gatheringId, userId);
  const entries = await deps.db.select().from(schema.ledgerEntries);
  expect(entries.map((entry) => [entry.idempotencyKey, entry.delta]).sort()).toEqual([
    [`${key}:fund`, 1],
    [`${key}:user`, 4],
    [`${key}:xp`, 5],
  ]);
});

test("contributors who leave or become guests recover receipts without admitting fresh guest rewards", async () => {
  const { db } = deps;
  const [ownerId, formerMemberId, demotedMemberId, guestId] = await Promise.all([
    makeUser(db, "collab_owner"),
    makeUser(db, "collab_former"),
    makeUser(db, "collab_demoted"),
    makeUser(db, "collab_guest"),
  ]);
  const spaceId = await makeSpace(db, ownerId);
  await db.insert(schema.spaceMembers).values([
    { spaceId, userId: formerMemberId, role: "member" },
    { spaceId, userId: demotedMemberId, role: "member" },
    { spaceId, userId: guestId, role: "guest" },
  ]);
  const zoneId = Bun.randomUUIDv7();
  await db
    .insert(schema.zones)
    .values({ id: zoneId, spaceId, zoneKey: "collab-recovery", name: "Gathering" });
  const recoveryClock = new FakeClock(clock.now());
  const endedAt = recoveryClock.now().getTime() - 3 * MINUTE_MS;
  const startedAt = endedAt - 35 * MINUTE_MS;
  const gathering = { gatheringId: Bun.randomUUIDv7(), spaceId, zoneId, startedAt, endedAt };
  await db.insert(schema.gatherings).values({
    id: gathering.gatheringId,
    spaceId,
    zoneId,
    startedAt: new Date(startedAt),
    endedAt: new Date(endedAt),
    peakMembers: 3,
  });

  const collabDocName = boardDocName(spaceId, Bun.randomUUIDv7());
  await db
    .insert(schema.collabDocs)
    .values({ name: collabDocName, spaceId, kind: "board", yjsState: Uint8Array.of(1) });
  const contributions = [formerMemberId, demotedMemberId, guestId].map((userId) => ({
    spaceId,
    zoneId,
    userId,
    sourceBusEventId: Bun.randomUUIDv7(),
  }));
  await db.insert(schema.collabRewardUpdates).values(
    contributions.flatMap(({ userId, sourceBusEventId }) =>
      Array.from({ length: 20 }, () => ({
        collabDocName,
        spaceId,
        zoneId,
        userId,
        updatedAt: new Date(endedAt - MINUTE_MS),
        busEventId: sourceBusEventId,
      })),
    ),
  );

  const capStore = new MemoryRewardCapStore(recoveryClock);
  const engineDeps = { ...deps, clock: recoveryClock, capStore };
  const reserve = spyOn(capStore, "reserve");
  const [formerContribution, demotedContribution, guestContribution] = contributions;
  if (!formerContribution || !demotedContribution || !guestContribution)
    throw new Error("Contributors missing");
  const interrupted = spyOn(db, "transaction");
  try {
    for (const contribution of [formerContribution, demotedContribution]) {
      interrupted.mockRejectedValueOnce(new Error("ledger transaction interrupted"));
      await expect(rewardCollabContribution(engineDeps, contribution)).rejects.toThrow(
        "ledger transaction interrupted",
      );
    }
  } finally {
    interrupted.mockRestore();
  }
  await db
    .delete(schema.spaceMembers)
    .where(and(eq(schema.spaceMembers.spaceId, spaceId), eq(schema.spaceMembers.userId, formerMemberId)));
  await db
    .update(schema.spaceMembers)
    .set({ role: "guest" })
    .where(and(eq(schema.spaceMembers.spaceId, spaceId), eq(schema.spaceMembers.userId, demotedMemberId)));
  const rewardKey = (userId: string) =>
    rewardIdempotencyKey("collab_contribution", gathering.gatheringId, userId);
  await rewardCollabContribution(engineDeps, guestContribution);
  expect(reserve).toHaveBeenCalledTimes(2);
  expect(await capStore.readReceipt(`cap:${rewardKey(guestId)}:receipt`)).toBeNull();

  recoveryClock.set(new Date(endedAt + 5 * DAY_MS));
  expect(await rewardGatheringContributions(engineDeps, gathering)).toBeUndefined();
  expect(await rewardGatheringContributions(engineDeps, gathering)).toBeUndefined();
  expect(reserve).toHaveBeenCalledTimes(2);
  const entries = await db
    .select()
    .from(schema.ledgerEntries)
    .where(eq(schema.ledgerEntries.refId, gathering.gatheringId));
  expect(entries.map(({ idempotencyKey }) => idempotencyKey).sort()).toEqual(
    [formerMemberId, demotedMemberId]
      .flatMap((id) => ["user", "fund", "xp"].map((suffix) => `${rewardKey(id)}:${suffix}`))
      .sort(),
  );
});

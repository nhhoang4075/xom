import { expect, test } from "bun:test";
import { MemoryRewardCapStore } from "@xom/adapters";
import { MINUTE_MS, rewardIdempotencyKey } from "@xom/core/rules";
import { boardDocName } from "@xom/core/rules/collab-doc-name";
import { schema } from "@xom/db";
import {
  publishPendingCollabContributions,
  rewardCollabContribution,
  rewardGatheringContributions,
  saveBoardState,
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
  await saveBoardState(deps, { name, state: Uint8Array.of(1), contributions: [first] });
  await saveBoardState(deps, {
    name,
    state: Uint8Array.of(2),
    contributions: [second, batch(userId, 1, outside), batch(guestId, 20, within)],
  });
  await saveBoardState(deps, {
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
  await saveBoardState(deps, { name, state: Uint8Array.of(3), contributions: [late] });
  await saveBoardState(deps, { name, state: Uint8Array.of(3), contributions: [late] });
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

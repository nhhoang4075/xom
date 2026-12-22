import { expect, spyOn, test } from "bun:test";
import { FakeClock, MemoryRewardCapStore } from "@xom/adapters";
import { DAY_MS } from "@xom/core/rules";
import { boardDocName } from "@xom/core/rules/collab-doc-name";
import { schema } from "@xom/db";
import { eq, sql } from "drizzle-orm";
import { deleteExpiredCollabContributions } from "#src/collab/contribution-cleanup.ts";
import {
  dueGatheringChecks,
  recordGatheringCheck,
  runGatheringCheck,
} from "#src/economy/gathering-checks.ts";
import { deleteExpiredRewardRecords } from "#src/economy/reward-cleanup.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("reward_cleanup");
const { collabDocs, collabRewardUpdates, gatheringChecks, rewardExaminations, zoneVisits, zones } = schema;
const now = Date.parse("2026-12-12T00:00:00Z");
const quiet = { info() {}, warn() {}, error() {} };
const retryDelays = [5, 10, 20, 40, 80, 160, 300, 300].map((seconds) => seconds * 1_000);

async function seed(tag: string, at: Date) {
  const { db } = deps;
  const userId = await makeUser(db, tag);
  const spaceId = await makeSpace(db, userId);
  const zoneId = Bun.randomUUIDv7();
  await db.insert(zones).values({ id: zoneId, spaceId, zoneKey: "meeting-a", name: "Meeting A" });
  const visit = { userId, spaceId, zoneId, enteredAt: at, lastSeenAt: at, leftAt: at };
  const visitIds = [Bun.randomUUIDv7(), Bun.randomUUIDv7(), Bun.randomUUIDv7()] as const;
  await db.insert(zoneVisits).values(visitIds.map((id) => ({ ...visit, id })));
  return { userId, spaceId, zoneId, visitIds };
}

test("cleanup removes expired reward data and keeps pending work and records at the cutoff", async () => {
  const { db } = deps;
  const cutoff = new Date(now - 30 * DAY_MS);
  const expired = new Date(cutoff.getTime() - 1);
  const {
    userId,
    spaceId,
    zoneId,
    visitIds: [expiredVisit, recentVisit, pendingVisit],
  } = await seed("cleanup", expired);
  await db.insert(gatheringChecks).values([
    { zoneVisitId: expiredVisit, dueAt: expired, completedAt: expired },
    { zoneVisitId: recentVisit, dueAt: expired, completedAt: cutoff },
    { zoneVisitId: pendingVisit, dueAt: expired, completedAt: null },
  ]);
  await db.insert(rewardExaminations).values([
    { idempotencyKey: "expired", createdAt: expired },
    { idempotencyKey: "at-cutoff", createdAt: cutoff },
  ]);
  const collabDocName = boardDocName(spaceId, Bun.randomUUIDv7());
  await db
    .insert(collabDocs)
    .values({ name: collabDocName, spaceId, kind: "board", yjsState: new Uint8Array() });
  const evidence = {
    collabDocName,
    spaceId,
    zoneId,
    userId,
    busEventId: Bun.randomUUIDv7(),
    updatedAt: expired,
  };
  await db.insert(collabRewardUpdates).values([
    { ...evidence, publishedAt: expired },
    { ...evidence, publishedAt: cutoff },
    { ...evidence, publishedAt: null },
  ]);
  await db.delete(collabDocs).where(eq(collabDocs.name, collabDocName));

  const retainedEvidence = await db.select().from(collabRewardUpdates);
  expect(retainedEvidence).toHaveLength(3);
  expect(retainedEvidence.every((row) => row.collabDocName === collabDocName)).toBe(true);
  expect(retainedEvidence.every((row) => row.busEventId === evidence.busEventId)).toBe(true);

  const cleanupDeps = { db, clock: new FakeClock(new Date(now)) };
  expect(await deleteExpiredRewardRecords(cleanupDeps)).toEqual({ checks: 1, examinations: 1 });
  expect(await deleteExpiredCollabContributions(cleanupDeps)).toBe(1);
  expect((await db.select().from(gatheringChecks)).map((r) => r.zoneVisitId).sort()).toEqual(
    [recentVisit, pendingVisit].sort(),
  );
  expect((await db.select().from(rewardExaminations)).map((r) => r.idempotencyKey)).toEqual(["at-cutoff"]);
  const updates = await db.select().from(collabRewardUpdates);
  expect(updates).toHaveLength(2);
  expect(updates.some((r) => r.publishedAt === null)).toBe(true);
  expect(updates.some((r) => r.publishedAt?.getTime() === cutoff.getTime())).toBe(true);
});

test("gathering check retries back off to five minutes and complete after recovery", async () => {
  const { db } = deps;
  const {
    visitIds: [zoneVisitId],
  } = await seed("backoff", new Date(now - DAY_MS));
  await recordGatheringCheck(deps, zoneVisitId, now - DAY_MS);
  const clock = new FakeClock(new Date(now));
  const retryDeps = { ...deps, clock, capStore: new MemoryRewardCapStore(clock), logger: quiet };
  const interrupted = spyOn(db, "transaction");
  try {
    for (const [i, delay] of retryDelays.entries()) {
      interrupted.mockRejectedValueOnce(new Error("Database temporarily unavailable"));
      await expect(runGatheringCheck(retryDeps, zoneVisitId)).rejects.toThrow(
        "Database temporarily unavailable",
      );
      const [check] = await db
        .select()
        .from(gatheringChecks)
        .where(eq(gatheringChecks.zoneVisitId, zoneVisitId));
      expect(check).toMatchObject({ attempts: i + 1, dueAt: new Date(clock.now().getTime() + delay) });
      clock.advance(delay - 1);
      expect(await dueGatheringChecks(retryDeps)).not.toContain(zoneVisitId);
      clock.advance(1);
      expect(await dueGatheringChecks(retryDeps)).toContain(zoneVisitId);
    }
  } finally {
    interrupted.mockRestore();
  }
  await runGatheringCheck(retryDeps, zoneVisitId);
  expect(await dueGatheringChecks(retryDeps)).not.toContain(zoneVisitId);
  const [check] = await db.select().from(gatheringChecks).where(eq(gatheringChecks.zoneVisitId, zoneVisitId));
  expect(check?.completedAt).toEqual(clock.now());
});

test("a failed visit lookup persists the gathering retry schedule and skips early attempts", async () => {
  const { db } = deps;
  const leftAt = now - DAY_MS;
  const {
    visitIds: [zoneVisitId],
  } = await seed("lookup", new Date(leftAt));
  await recordGatheringCheck(deps, zoneVisitId, leftAt);
  const clock = new FakeClock(new Date(now));
  const retryDeps = { ...deps, clock, capStore: new MemoryRewardCapStore(clock), logger: quiet };
  const checks = () => db.select().from(gatheringChecks).where(eq(gatheringChecks.zoneVisitId, zoneVisitId));

  for (const [i, delay] of retryDelays.entries()) {
    await db.execute(sql`ALTER TABLE zone_visits RENAME COLUMN left_at TO unavailable_left_at`);
    try {
      await expect(runGatheringCheck(retryDeps, zoneVisitId)).rejects.toThrow("Failed query: select");
    } finally {
      await db.execute(sql`ALTER TABLE zone_visits RENAME COLUMN unavailable_left_at TO left_at`);
    }
    const scheduled = { attempts: i + 1, dueAt: new Date(clock.now().getTime() + delay), completedAt: null };
    expect((await checks())[0]).toMatchObject(scheduled);
    clock.advance(delay - 1);
    expect(await dueGatheringChecks(retryDeps)).not.toContain(zoneVisitId);
    expect(await runGatheringCheck(retryDeps, zoneVisitId)).toEqual([]);
    expect((await checks())[0]).toMatchObject(scheduled);
    clock.advance(1);
    expect(await dueGatheringChecks(retryDeps)).toContain(zoneVisitId);
  }

  await runGatheringCheck(retryDeps, zoneVisitId);
  expect((await checks())[0]?.completedAt).toEqual(clock.now());
});

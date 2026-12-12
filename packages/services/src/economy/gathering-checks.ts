import { GATHERING_DEFAULTS } from "@xom/core/rules";
import { schema } from "@xom/db";
import { and, asc, eq, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { closeEndedGatherings } from "#src/economy/gathering-rewards.ts";
import type { RewardEngineDeps } from "#src/economy/reward-engine.ts";

const { gatheringChecks, zoneVisits } = schema;
const RETRY_DELAY_MS = 5_000;
const MAX_RETRY_DELAY_MS = 5 * 60_000;
const WORLD_FLUSH_GRACE_MS = 1000;

export function gatheringCheckDueAt(leftAt: number): number {
  return leftAt + GATHERING_DEFAULTS.dipToleranceMs + WORLD_FLUSH_GRACE_MS + 1;
}

export async function recordGatheringCheck(
  { db }: Pick<RewardEngineDeps, "db">,
  zoneVisitId: string,
  leftAt: number,
): Promise<void> {
  await db
    .insert(gatheringChecks)
    .values({
      zoneVisitId,
      dueAt: new Date(gatheringCheckDueAt(leftAt)),
    })
    .onConflictDoNothing({ target: gatheringChecks.zoneVisitId });
}

export async function runGatheringCheck(deps: RewardEngineDeps, zoneVisitId: string) {
  const [visit] = await deps.db
    .select({
      zoneId: zoneVisits.zoneId,
      spaceId: zoneVisits.spaceId,
      leftAt: zoneVisits.leftAt,
      attempts: gatheringChecks.attempts,
    })
    .from(gatheringChecks)
    .innerJoin(zoneVisits, eq(zoneVisits.id, gatheringChecks.zoneVisitId))
    .where(
      and(
        eq(gatheringChecks.zoneVisitId, zoneVisitId),
        isNull(gatheringChecks.completedAt),
        isNotNull(zoneVisits.leftAt),
        lte(gatheringChecks.dueAt, deps.clock.now()),
      ),
    );
  if (!visit?.leftAt) return [];

  try {
    const { closed } = await closeEndedGatherings(deps, {
      spaceId: visit.spaceId,
      zoneId: visit.zoneId,
      sourceAtMs: visit.leftAt.getTime(),
    });
    await deps.db
      .update(gatheringChecks)
      .set({ completedAt: deps.clock.now() })
      .where(and(eq(gatheringChecks.zoneVisitId, zoneVisitId), isNull(gatheringChecks.completedAt)));
    return closed;
  } catch (error) {
    const delay = Math.min(MAX_RETRY_DELAY_MS, RETRY_DELAY_MS * 2 ** visit.attempts);
    await deps.db
      .update(gatheringChecks)
      .set({
        dueAt: new Date(deps.clock.now().getTime() + delay),
        attempts: sql`${gatheringChecks.attempts} + 1`,
      })
      .where(
        and(
          eq(gatheringChecks.zoneVisitId, zoneVisitId),
          isNull(gatheringChecks.completedAt),
          eq(gatheringChecks.attempts, visit.attempts),
        ),
      );
    throw error;
  }
}

export async function dueGatheringChecks({ db, clock }: Pick<RewardEngineDeps, "db" | "clock">) {
  const rows = await db
    .select({ zoneVisitId: gatheringChecks.zoneVisitId })
    .from(gatheringChecks)
    .where(and(isNull(gatheringChecks.completedAt), lte(gatheringChecks.dueAt, clock.now())))
    .orderBy(asc(gatheringChecks.dueAt))
    .limit(25);
  return rows.map(({ zoneVisitId }) => zoneVisitId);
}

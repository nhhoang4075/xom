import { DAY_MS, REWARD_DATA_RETENTION_DAYS } from "@xom/core/rules";
import { schema } from "@xom/db";
import { asc, inArray, lt } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { gatheringChecks, rewardExaminations } = schema;
const BATCH_SIZE = 10_000;

export async function deleteExpiredRewardRecords({ db, clock }: Pick<Deps, "db" | "clock">) {
  const cutoff = new Date(clock.now().getTime() - REWARD_DATA_RETENTION_DAYS * DAY_MS);
  const checks = db
    .select({ id: gatheringChecks.zoneVisitId })
    .from(gatheringChecks)
    .where(lt(gatheringChecks.completedAt, cutoff))
    .orderBy(asc(gatheringChecks.completedAt))
    .limit(BATCH_SIZE);
  const examinations = db
    .select({ id: rewardExaminations.idempotencyKey })
    .from(rewardExaminations)
    .where(lt(rewardExaminations.createdAt, cutoff))
    .orderBy(asc(rewardExaminations.createdAt))
    .limit(BATCH_SIZE);

  const [deletedChecks, deletedExaminations] = await Promise.all([
    db
      .delete(gatheringChecks)
      .where(inArray(gatheringChecks.zoneVisitId, checks))
      .returning({ id: gatheringChecks.zoneVisitId }),
    db
      .delete(rewardExaminations)
      .where(inArray(rewardExaminations.idempotencyKey, examinations))
      .returning({ id: rewardExaminations.idempotencyKey }),
  ]);
  return { checks: deletedChecks.length, examinations: deletedExaminations.length };
}

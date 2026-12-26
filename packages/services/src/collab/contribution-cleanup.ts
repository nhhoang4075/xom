import { DAY_MS, REWARD_DATA_RETENTION_DAYS } from "@xom/core/rules";
import { schema } from "@xom/db";
import { asc, inArray, isNotNull, lt } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { collabRewardUpdates } = schema;
const BATCH_SIZE = 10_000;

export async function deleteExpiredCollabContributions({ db, clock }: Pick<Deps, "db" | "clock">) {
  const cutoff = new Date(clock.now().getTime() - REWARD_DATA_RETENTION_DAYS * DAY_MS);
  const expired = db
    .select({ id: collabRewardUpdates.id })
    .from(collabRewardUpdates)
    .where(lt(collabRewardUpdates.publishedAt, cutoff))
    .orderBy(asc(collabRewardUpdates.publishedAt))
    .limit(BATCH_SIZE);

  const result = await db
    .delete(collabRewardUpdates)
    .where(inArray(collabRewardUpdates.id, expired))
    .returning({ id: collabRewardUpdates.id });
  return result.length;
}

export async function nextCollabContributionExpiry({ db }: Pick<Deps, "db">): Promise<Date | null> {
  const [row] = await db
    .select({ publishedAt: collabRewardUpdates.publishedAt })
    .from(collabRewardUpdates)
    .where(isNotNull(collabRewardUpdates.publishedAt))
    .orderBy(asc(collabRewardUpdates.publishedAt))
    .limit(1);
  return row?.publishedAt ? new Date(row.publishedAt.getTime() + REWARD_DATA_RETENTION_DAYS * DAY_MS) : null;
}

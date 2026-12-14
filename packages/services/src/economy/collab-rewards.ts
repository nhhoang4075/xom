import {
  COLLAB_CONTRIBUTION_MIN_UPDATES,
  GATHERING_CHECK_WINDOW_MS,
  REWARD_RULES,
  rewardIdempotencyKey,
} from "@xom/core/rules";
import { schema } from "@xom/db";
import { and, countDistinct, eq, gte, isNotNull, lte } from "drizzle-orm";
import { applyCappedReward, type RewardEngineDeps } from "#src/economy/reward-engine.ts";

const { collabRewardUpdates, gatherings, spaceMembers } = schema;
const reason = "collab_contribution";

interface ContributionWindow {
  gatheringId: string;
  spaceId: string;
  zoneId: string;
  startedAt: number;
  endedAt: number;
}

async function rewardContributions(
  deps: RewardEngineDeps,
  gathering: ContributionWindow,
  sourceBusEventId: string,
  expiresAtMs: number,
  contributorId?: string,
): Promise<"expired" | undefined> {
  const contributors = await deps.db
    .select({ userId: collabRewardUpdates.userId, role: spaceMembers.role })
    .from(collabRewardUpdates)
    .leftJoin(
      spaceMembers,
      and(
        eq(spaceMembers.spaceId, collabRewardUpdates.spaceId),
        eq(spaceMembers.userId, collabRewardUpdates.userId),
      ),
    )
    .where(
      and(
        eq(collabRewardUpdates.spaceId, gathering.spaceId),
        eq(collabRewardUpdates.zoneId, gathering.zoneId),
        gte(collabRewardUpdates.updatedAt, new Date(gathering.startedAt)),
        lte(collabRewardUpdates.updatedAt, new Date(gathering.endedAt)),
        contributorId ? eq(collabRewardUpdates.userId, contributorId) : undefined,
      ),
    )
    .groupBy(collabRewardUpdates.userId, spaceMembers.role)
    .having(gte(countDistinct(collabRewardUpdates.id), COLLAB_CONTRIBUTION_MIN_UPDATES));

  let expired = false;
  for (const { userId, role } of contributors) {
    const recoveryOnly = role === null || role === "guest";
    const result = await applyCappedReward(deps, {
      userId,
      spaceId: gathering.spaceId,
      reason,
      amount: REWARD_RULES[reason].coins ?? 0,
      idempotencyKey: rewardIdempotencyKey(reason, gathering.gatheringId, userId),
      sourceBusEventId,
      atMs: gathering.endedAt,
      expiresAtMs,
      recoveryOnly,
      refKind: "gathering",
      refId: gathering.gatheringId,
    });
    if (result.expired && !recoveryOnly) expired = true;
  }
  if (expired) return "expired";
}

export async function rewardGatheringContributions(
  deps: RewardEngineDeps,
  gathering: ContributionWindow,
  expiresAtMs = gathering.endedAt + GATHERING_CHECK_WINDOW_MS,
): Promise<"expired" | undefined> {
  return rewardContributions(deps, gathering, gathering.gatheringId, expiresAtMs);
}

export async function rewardCollabContribution(
  deps: RewardEngineDeps,
  input: { spaceId: string; zoneId: string; userId: string; sourceBusEventId: string },
): Promise<void> {
  const matches = await deps.db
    .selectDistinct({
      gatheringId: gatherings.id,
      startedAt: gatherings.startedAt,
      endedAt: gatherings.endedAt,
    })
    .from(collabRewardUpdates)
    .innerJoin(
      gatherings,
      and(
        eq(gatherings.spaceId, collabRewardUpdates.spaceId),
        eq(gatherings.zoneId, collabRewardUpdates.zoneId),
        lte(gatherings.startedAt, collabRewardUpdates.updatedAt),
        gte(gatherings.endedAt, collabRewardUpdates.updatedAt),
      ),
    )
    .where(
      and(
        eq(collabRewardUpdates.busEventId, input.sourceBusEventId),
        eq(collabRewardUpdates.spaceId, input.spaceId),
        eq(collabRewardUpdates.zoneId, input.zoneId),
        eq(collabRewardUpdates.userId, input.userId),
        isNotNull(gatherings.endedAt),
      ),
    )
    .orderBy(gatherings.endedAt);

  for (const match of matches) {
    if (!match.endedAt) continue;
    await rewardContributions(
      deps,
      {
        gatheringId: match.gatheringId,
        spaceId: input.spaceId,
        zoneId: input.zoneId,
        startedAt: match.startedAt.getTime(),
        endedAt: match.endedAt.getTime(),
      },
      input.sourceBusEventId,
      match.endedAt.getTime() + GATHERING_CHECK_WINDOW_MS,
      input.userId,
    );
  }
}

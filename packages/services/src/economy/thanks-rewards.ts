import { REWARD_RULES, rewardIdempotencyKey } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { eq } from "drizzle-orm";
import { applyCappedReward, type RewardEngineDeps } from "#src/economy/reward-engine.ts";

export async function rewardThanks(
  deps: RewardEngineDeps,
  event: Extract<BusEvent, { type: "thanks.sent" }>,
): Promise<void> {
  const [row] = await deps.db.select().from(schema.thanks).where(eq(schema.thanks.id, event.data.thanksId));
  if (
    !row ||
    row.toUserId !== event.data.toUserId ||
    row.fromUserId !== event.data.fromUserId ||
    row.spaceId !== event.spaceId
  )
    return;
  await applyCappedReward(deps, {
    userId: row.toUserId,
    spaceId: row.spaceId,
    reason: "thanks",
    amount: REWARD_RULES.thanks.coins ?? 0,
    idempotencyKey: rewardIdempotencyKey("thanks", row.id, row.toUserId),
    sourceBusEventId: event.busEventId,
    atMs: row.createdAt.getTime(),
    refKind: "thanks",
    refId: row.id,
  });
}

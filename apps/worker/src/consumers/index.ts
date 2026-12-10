import type { AnyConsumer } from "#src/consumer.ts";
import { collabRewardsConsumer } from "#src/consumers/collab-rewards.ts";
import { gatheringRewardsConsumer } from "#src/consumers/gathering-rewards.ts";

export const consumers: readonly AnyConsumer[] = [gatheringRewardsConsumer, collabRewardsConsumer];

import type { AnyConsumer } from "#src/consumer.ts";
import { collabRewardsConsumer } from "#src/consumers/collab-rewards.ts";
import { gatheringRewardsConsumer } from "#src/consumers/gathering-rewards.ts";

// TODO(spec/02 §6.4): Consume chat.sent mentions and mentionAll with dedupe_key and existing notification settings.
export const consumers: readonly AnyConsumer[] = [gatheringRewardsConsumer, collabRewardsConsumer];

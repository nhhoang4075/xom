import { rewardCollabContribution } from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";

export const collabRewardsConsumer = defineConsumer({
  name: "collab-rewards",
  types: ["collab.contributed"],
  async handle(event, deps) {
    if (!event.spaceId || !event.data.zoneId) return;
    await rewardCollabContribution(deps, {
      spaceId: event.spaceId,
      zoneId: event.data.zoneId,
      userId: event.data.userId,
      atMs: event.t,
      sourceBusEventId: event.busEventId,
    });
  },
});

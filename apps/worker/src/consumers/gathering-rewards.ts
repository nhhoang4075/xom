import { closeEndedGatherings } from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";
import { enqueueGatheringClose } from "#src/jobs/gathering-close.ts";

export const gatheringRewardsConsumer = defineConsumer({
  name: "gathering-rewards",
  types: ["zone.left"],
  async handle(event, deps) {
    if (!event.spaceId) return;
    const { hasOngoing } = await closeEndedGatherings(deps, {
      spaceId: event.spaceId,
      zoneId: event.data.zoneId,
      sourceBusEventId: event.busEventId,
    });
    if (hasOngoing && deps.jobQueue) {
      await enqueueGatheringClose(deps.jobQueue, {
        spaceId: event.spaceId,
        zoneId: event.data.zoneId,
        sourceBusEventId: event.busEventId,
      });
    }
  },
});

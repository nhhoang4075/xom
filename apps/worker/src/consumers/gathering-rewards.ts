import { gatheringCheckDueAt, recordGatheringCheck, runGatheringCheck } from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";
import { enqueueGatheringClose } from "#src/jobs/gathering-close.ts";

export const gatheringRewardsConsumer = defineConsumer({
  name: "gathering-rewards",
  types: ["zone.left"],
  async handle(event, deps) {
    if (!event.spaceId) return;
    const { zoneVisitId, leftAt } = event.data;
    await recordGatheringCheck(deps, zoneVisitId, leftAt);
    const delayMs = gatheringCheckDueAt(leftAt) - deps.clock.now().getTime();
    if (delayMs <= 0) {
      await runGatheringCheck(deps, zoneVisitId);
    } else if (deps.jobQueue) {
      await enqueueGatheringClose(deps.jobQueue, zoneVisitId, delayMs);
    }
  },
});

import { notifySpaceEventNotification } from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";

export const spaceEventNotifier = defineConsumer({
  name: "space-event-notifier",
  types: ["member.joined", "reward.granted", "quest.progressed", "area.unlocked", "vote.opened"],
  handle: async (event, deps) => {
    await notifySpaceEventNotification(deps, event);
  },
});

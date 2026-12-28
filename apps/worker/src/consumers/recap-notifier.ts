import { notifyRecapReady, recapSourceOfEvent } from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";

export const recapNotifier = defineConsumer({
  name: "recap-notifier",
  types: ["gathering.ended", "focus.ended", "meetup.ended"],
  handle: async (event, deps) => {
    const source = await recapSourceOfEvent(deps, event);
    if (source) await notifyRecapReady(deps, source);
  },
});

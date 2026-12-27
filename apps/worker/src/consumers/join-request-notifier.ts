import { notifyJoinRequested, notifyJoinResolved } from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";

export const joinRequestNotifier = defineConsumer({
  name: "join-request-notifier",
  types: ["join.requested", "join.resolved"],
  handle: async (event, deps) => {
    if (event.type === "join.requested") await notifyJoinRequested(deps, event);
    else if (event.type === "join.resolved") await notifyJoinResolved(deps, event);
  },
});

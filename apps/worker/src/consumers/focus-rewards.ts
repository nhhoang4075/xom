import { rewardFocusSession } from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";

export const focusRewardsConsumer = defineConsumer({
  name: "focus-rewards",
  types: ["focus.ended"],
  handle: (event, deps) => rewardFocusSession(deps, event),
});

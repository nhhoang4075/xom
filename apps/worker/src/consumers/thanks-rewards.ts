import { rewardThanks } from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";
export const thanksRewardsConsumer = defineConsumer({
  name: "thanks-rewards",
  types: ["thanks.sent"],
  async handle(event, deps) {
    await rewardThanks(deps, event);
  },
});

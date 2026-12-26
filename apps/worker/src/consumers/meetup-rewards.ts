import { rewardMeetup } from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";

export const meetupRewardsConsumer = defineConsumer({
  name: "meetup-rewards",
  types: ["meetup.ended"],
  handle: (event, deps) => rewardMeetup(deps, event),
});

import { defineConsumer } from "#src/consumer.ts";
import { scheduleMeetupClock } from "#src/jobs/meetup-clock.ts";

export const meetupScheduler = defineConsumer({
  name: "meetup-scheduler",
  types: ["meetup.created", "meetup.updated"],
  handle: async (event, deps) => {
    if (!deps.jobQueue) throw new Error("meetup-scheduler needs a job queue");
    await scheduleMeetupClock(deps.jobQueue, event.data, deps.clock.now().getTime());
  },
});

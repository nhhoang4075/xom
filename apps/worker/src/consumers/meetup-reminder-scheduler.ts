import { canScheduleReminder } from "@xom/core/rules";
import { loadMeetupOccurrence } from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";
import { enqueueMeetupReminder, removeMeetupReminder } from "#src/jobs/meetup-reminder.ts";

export const meetupReminderScheduler = defineConsumer({
  name: "meetup-reminder-scheduler",
  types: ["meetup.created", "meetup.updated", "meetup.cancelled"],
  handle: async (event, deps) => {
    if (!deps.jobQueue) throw new Error("Meetup reminders need a job queue");
    const occurrence = await loadMeetupOccurrence(deps, event.data.meetupId);
    if (!occurrence) return;
    if (occurrence.cancelled) {
      await removeMeetupReminder(deps.jobQueue, occurrence);
      return;
    }
    const now = deps.clock.now().getTime();
    if (canScheduleReminder(occurrence.startsAt, now))
      await enqueueMeetupReminder(deps.jobQueue, occurrence, now);
  },
});

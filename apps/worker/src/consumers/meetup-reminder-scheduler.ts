import { canScheduleReminder } from "@xom/core/rules";
import { loadMeetupReminders } from "@xom/services";
import { defineConsumer } from "#src/consumer.ts";
import { enqueueMeetupReminder, removeMeetupReminder } from "#src/jobs/meetup-reminder.ts";

export const meetupReminderScheduler = defineConsumer({
  name: "meetup-reminder-scheduler",
  types: ["meetup.created", "meetup.updated", "meetup.cancelled"],
  handle: async (event, deps) => {
    if (!deps.jobQueue) throw new Error("Meetup reminders need a job queue");
    const meetup = await loadMeetupReminders(deps, event.data.meetupId);
    if (!meetup) return;
    const now = deps.clock.now().getTime();
    for (const reminder of meetup.reminders) {
      if (meetup.cancelled) await removeMeetupReminder(deps.jobQueue, reminder);
      else if (canScheduleReminder(reminder.startsAt, now))
        await enqueueMeetupReminder(deps.jobQueue, reminder, now);
    }
  },
});

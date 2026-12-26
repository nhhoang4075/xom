# calendar

Use cases for space calendar events (`meetups`) and RSVP responses (`meetup_rsvps`).

`meetup-reminders.ts` sends the 10-minute reminder (spec/02 §4.4, F-CAL-04). `remindMeetup` reads the event, RSVPs, membership and settings again before it sends, so a job left over from an edit or a cancellation sends nothing. The dedupe key is `meetup_starting:{meetupId}:{startsAt}:{userId}`. `muteSpace` keeps only people who answered yes (spec/02 §6.2). When in-app is off and push is on, it publishes `notification.push_requested`. A reminder delayed by an outage is still sent until the event starts.

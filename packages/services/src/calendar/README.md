# calendar

Use cases for space calendar events (`meetups`) and RSVP responses (`meetup_rsvps`).

| File | Responsibility |
| --- | --- |
| `meetups.ts` | Create, list, view, edit and cancel meetups, RSVP; publishes `meetup.created`, `meetup.updated`, `meetup.cancelled`. |
| `live-meetups.ts` | `loadLiveMeetups` and `loadMeetupForWorld`: the live meetups that have a hosting zone, with host and invitees, for the world. `loadMeetupBrief`: one meetup that is not cancelled, as `MeetupBrief`. |
| `meetup-clock.ts` | `runMeetupClock`: for a worker job, if the meetup still has that time, publishes `meetup.started` / `meetup.ended`, or for the reminder writes `meetup_starting` (RSVP yes or maybe, or invited with no answer; current members; `in_app` on; `muteSpace` skips everyone but those who answered yes) and publishes `meetup.reminded`. The notification dedupe key holds the start time, so a repeated job writes nothing new. |

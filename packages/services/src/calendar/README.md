# calendar

Use cases for space calendar events (`meetups`) and RSVP responses (`meetup_rsvps`).

| File | Responsibility |
| --- | --- |
| `meetups.ts` | Create, list, view, edit and cancel meetups, RSVP; publishes `meetup.created`, `meetup.updated`, `meetup.cancelled`. |
| `live-meetups.ts` | `loadLiveMeetups` and `loadMeetupForWorld`: the live meetups that have a hosting zone, with host and invitees, for the world. |
| `meetup-clock.ts` | `runMeetupClock`: publishes `meetup.started` / `meetup.ended` for a worker job if the meetup still starts or ends at that time. |

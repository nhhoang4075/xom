# calendar

Use cases for space calendar events (`meetups`) and RSVP responses (`meetup_rsvps`).

| File | Responsibility |
|---|---|
| `meetups.ts` | Create, list, edit, cancel, RSVP. `listMeetups` returns one item per occurrence in the range. |
| `meetup-exceptions.ts` | Edit or cancel one occurrence (`updateMeetupOccurrence`, `cancelMeetupOccurrence`). |
| `zone-reservations.ts` | Zone permission check and the overlap check of reserved zones, under a lock per zone. |
| `meetup-occurrences.ts` | Occurrences of a stored row with its exceptions applied (`meetupOccurrences`), the SQL range filter for one-off and repeating rows (`seriesTouches`), and zones in use at a time (`listOccupiedZoneIds`). |

A repeating meetup is one row with an `rrule`. Its days follow `meetups.timezone`, the time zone of the xóm when it started repeating. `updateMeetup` and `cancelMeetup` act on the whole series; `cancelled_at` applies only to occurrences that had not ended by then. Reserving a zone checks every occurrence, and an edit skips occurrences already over.

A change to one occurrence is stored in `meetups.exceptions`, keyed by its original start date, with only the fields that differ. It shares the RSVPs of the series and stays through a series edit while its date is still in the series. Both writers lock the row, so edits at the same time do not lose each other.

`meetup-reminders.ts` sends the 10-minute reminder of every occurrence (spec/02 §4.4, F-CAL-04). `remindMeetup` reads the event, RSVPs, membership and settings again before it sends, so a job left over from an edit or a cancellation, of the event or of one occurrence, sends nothing. An occurrence changed on its own is reminded at its own time, with its own title and room. The dedupe key is `meetup_starting:{meetupId}:{startsAt}:{userId}`. `muteSpace` keeps only people who answered yes (spec/02 §6.2). When in-app is off and push is on, it publishes `notification.push_requested`. A reminder delayed by an outage is still sent until the event starts.

# calendar

Use cases for space calendar events (`meetups`) and RSVP responses (`meetup_rsvps`).

| File | Responsibility |
|---|---|
| `meetups.ts` | Create, list, edit, cancel, RSVP. `listMeetups` returns one item per occurrence in the range. |
| `meetup-occurrences.ts` | Occurrences of a stored row (`meetupOccurrences`), the SQL range filter for one-off and repeating rows (`seriesTouches`), and zones in use at a time (`listOccupiedZoneIds`). |

A repeating meetup is one row with an `rrule`. Its days follow `meetups.timezone`, the time zone of the xóm when it started repeating. Editing or cancelling acts on the whole series; `cancelled_at` applies only to occurrences that had not ended by then. Reserving a zone checks every occurrence, and an edit skips occurrences already over.

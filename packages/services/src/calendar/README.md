# calendar

Use cases for space calendar events (`meetups`) and RSVP responses (`meetup_rsvps`).

| File | Responsibility |
|---|---|
| `meetups.ts` | Create, list, edit, cancel, RSVP. `listMeetups` returns one item per occurrence in the range. |
| `meetup-exceptions.ts` | Edit or cancel one occurrence (`updateMeetupOccurrence`, `cancelMeetupOccurrence`). |
| `zone-reservations.ts` | Zone permission check and the overlap check of reserved zones, under a lock per zone; `loadZoneReservations` lists the occurrences of a space that reserve a zone and have not ended, for `apps/world`. `allowedUserIds` (the event pass, spec/02 `zone.bypass_lock`) is the host plus, for an `invited` event, the rows with `invited = true` whatever they answered, and for a `members` event, the people who answered `yes`. |
| `meetup-occurrences.ts` | Occurrences of a stored row with its exceptions applied (`meetupOccurrences`), the SQL range filter for one-off and repeating rows (`seriesTouches`), and zones in use at a time (`listOccupiedZoneIds`). |

A repeating meetup is one row with an `rrule`. Its days follow `meetups.timezone`, the time zone of the xóm when it started repeating. `updateMeetup` and `cancelMeetup` act on the whole series; `cancelled_at` applies only to occurrences that had not ended by then. Reserving a zone checks every occurrence, and an edit skips occurrences already over.

A change to one occurrence is stored in `meetups.exceptions`, keyed by its original start date, with only the fields that differ. It shares the RSVPs of the series and stays through a series edit while its date is still in the series. `keepStartedOccurrences` saves the occurrences that have started before a series edit, so they do not change; a started one-off that begins to repeat is kept the same way. Both writers lock the row, so edits at the same time do not lose each other.

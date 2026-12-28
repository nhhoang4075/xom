# calendar

Use cases for space calendar events (`meetups`) and RSVP responses (`meetup_rsvps`).

| File | Responsibility |
|---|---|
| `meetups.ts` | Create, list, edit, cancel, RSVP. `listMeetups` returns one item per occurrence in the range. |
| `meetup-exceptions.ts` | Edit or cancel one occurrence (`updateMeetupOccurrence`, `cancelMeetupOccurrence`). |
| `zone-reservations.ts` | Zone permission check and the overlap check of reserved zones, under a lock per zone; `loadZoneReservations` lists the occurrences of a space that reserve a zone and have not ended, for `apps/world`. `allowedUserIds` (the event pass, spec/02 `zone.bypass_lock`) is the host plus, for an `invited` event, the rows with `invited = true` whatever they answered, and for a `members` event, the people who answered `yes`. |
| `meetup-minutes.ts` | `minutesNoteIds`: which of the given occurrences have a minutes note now (F-COL-03, spec/02 §4.4). |
| `meetup-occurrence-lookup.ts` | `meetupsWithOccurrenceId`: the events behind an occurrence id, for minutes and recaps. |
| `meetup-occurrences.ts` | Occurrences of a stored row with its exceptions applied (`meetupOccurrences`), the SQL range filter for one-off and repeating rows (`seriesTouches`), and zones in use at a time (`listOccupiedZoneIds`). |

A repeating meetup is one row with an `rrule`. Its days follow `meetups.timezone`, the time zone of the xóm when it started repeating. `updateMeetup` and `cancelMeetup` act on the whole series; `cancelled_at` applies only to occurrences that had not ended by then. Reserving a zone checks every occurrence, and an edit skips occurrences already over.

A change to one occurrence is stored in `meetups.exceptions`, keyed by its original start date, with only the fields that differ. It shares the RSVPs of the series and stays through a series edit while its date is still in the series. `keepStartedOccurrences` saves the occurrences that have started before a series edit, so they do not change; a started one-off that begins to repeat is kept the same way. Both writers lock the row, so edits at the same time do not lose each other.

Minutes need no job: a note is derived from the event, like the note of a note board, so it is open the moment the occurrence starts. `meetups.create_notes` holds the option for the series and a kept occurrence holds its own `createNotes`, so a series edit does not change occurrences that have started. The first save by `apps/collab` creates the `collab_docs` row; from then on the minutes stay with the event even when the option is turned off or the event is cancelled. The name comes from the event and the occurrence date, so `notes_doc_name` is not used. Moving a one-off event to another date gives it a new note, as it gives it a new attendance list.

`meetup-attendance.ts` counts who was there and who came on time (F-CAL-06, spec/02 §4.4). `listEndedMeetups` finds occurrences that ended between one minute and seven days ago and marks the ones with a zone reservation and no attendance yet; the minute lets world save the last `zone_visits` marks. `recordAttendance` writes one `meetup_attendance` row per attendee in one statement and never changes a saved row. An open visit counts up to `last_seen_at`, so time while world was down is not credited. An occurrence nobody attended has no rows and is examined again until it is seven days old. `publishMeetupEnded` publishes `meetup.ended` with an ID derived from the event and the times of the occurrence, so repeated calls reach consumers once. A cancelled occurrence is not counted. `listAttendance` returns the rows of the occurrence named by `?occurrence=`; without it, the latest occurrence that has started.

`meetup-reminders.ts` sends the 10-minute reminder of every occurrence (spec/02 §4.4, F-CAL-04). `remindMeetup` reads the event, RSVPs, membership and settings again before it sends, so a job left over from an edit or a cancellation, of the event or of one occurrence, sends nothing. It holds a share lock on the event while it sends, so a cancel or a move waits for it or is seen by it. Recovery skips only an occurrence whose time was set (`time_set_at`, or `timeSetAt` of an exception, else creation) after its reminder point; other edits do not count. An occurrence changed on its own is reminded at its own time, with its own title and room. The dedupe key is `meetup_starting:{meetupId}:{startsAt}:{userId}`. `muteSpace` keeps only people who answered yes (spec/02 §6.2). When in-app is off and push is on, it publishes `notification.push_requested`. A reminder delayed by an outage is still sent until the event starts.

## Personal calendar link (F-CAL-07)

- `calendar-feed.ts` owns the token (`getCalendarFeedToken`, `rotateCalendarFeedToken`) and the content (`renderCalendarFeed`). `icalendar.ts` writes RFC 5545 text and knows nothing about meetups.
- `calendar_feeds` stores only the SHA-256 of a token. The token is the HMAC of the row ID with `refreshTokenSecret` under the label `calendar_feed:`, so the link can be shown again. When the secret changes, asking for the link issues a new one.
- A user has one active row. Rotating keeps the old row with `revoked_at`, so an old link answers `gone`; an unknown token, or an account that asked to be deleted, answers `not_found`.
- The feed holds the meetups of every xóm the user belongs to, with the same visibility as `listMeetups`, from `CALENDAR_FEED_PAST_DAYS` ago onwards. A cancelled meetup stays with `STATUS:CANCELLED` so that calendar apps mark it.
- A repeating meetup is one entry per occurrence, with its exceptions and cancellations applied. Its `UID` and link carry the original date of the occurrence. A series stays in the feed while any occurrence is inside the window; the repeat limit (`MEETUP.maxOccurrences`) bounds the number of entries.

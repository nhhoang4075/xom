# calendar

Use cases for space calendar events (`meetups`) and RSVP responses (`meetup_rsvps`).

`meetup-attendance.ts` counts who was there and who came on time (F-CAL-06, spec/02 §4.4). `listUncountedOccurrences` finds events with a zone reservation that ended between one minute and seven days ago and have no attendance yet; the minute lets world save the last `zone_visits` marks. `recordAttendance` writes one `meetup_attendance` row per attendee in one statement and never changes a saved row. An open visit counts up to `last_seen_at`, so time while world was down is not credited. An event nobody attended has no rows and is examined again until it is seven days old. `listAttendance` returns the rows of the event's own start time.

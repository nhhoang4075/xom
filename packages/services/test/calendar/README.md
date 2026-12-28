# calendar

Tests for meetup CRUD, permissions, duration limits, zone reservation conflicts, RSVPs, and attendance. `meetup-minutes.test.ts` checks when a minutes note opens, one note per occurrence, series edits, cancellation, and who may open it. `calendar-feed.test.ts` checks the personal calendar link (rotation, visibility, leaving a xóm), and `icalendar.test.ts` the RFC 5545 text.

`zone-reservations.test.ts` checks which reservations `loadZoneReservations` returns and who each one allows.

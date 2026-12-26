# calendar

Tests for meetup CRUD, permissions, duration limits, zone reservation conflicts, RSVPs, and attendance. `calendar-feed.test.ts` checks the personal calendar link (rotation, visibility, leaving a xóm), and `icalendar.test.ts` the RFC 5545 text.

`zone-reservations.test.ts` checks which reservations `loadZoneReservations` returns and who each one allows.

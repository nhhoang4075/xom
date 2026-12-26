# calendar

Use cases for space calendar events (`meetups`) and RSVP responses (`meetup_rsvps`).

`zone-reservations.ts` (`loadZoneReservations`) lists a space's events that reserve a zone, are not cancelled and have not ended, for `apps/world`. `allowedUserIds` is the host plus `meetup_rsvps.invited = true`; an answer alone does not count. One query reads both tables, so an event and its invitees always match.

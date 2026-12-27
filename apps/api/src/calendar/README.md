# calendar

REST controller and Nest module for space meetups, RSVP responses and the attendance list. It also serves the personal `.ics` link: `GET /me/calendar-feed`, `POST /me/calendar-feed/rotate` and the public `GET /calendar-feeds/:feedToken` (`text/calendar`, never cached). The link is built from `API_ORIGIN`, which production requires.

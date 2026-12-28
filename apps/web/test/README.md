# Web tests

Tests of the web app that need no browser. `onboarding.test.ts` and `onboarding-flow.test.tsx` cover `/onboarding`, the ways into it and the character reminder. `world-door-gates.test.ts` compares the client's `WorldModel` with a real `SpaceSim` for door states, zone access and rubber banding. `own-avatar-prediction.test.ts` and `client-logic.test.ts` cover prediction and the model. `world-client-tick.test.ts` covers client message serialization, connection timing and retry behavior. `google-login.test.ts` covers the Google login switch; `turnstile.test.ts` covers site key and token selection. `media-session.test.ts` and `stored-state.test.ts` cover the media session (with the fake client) and the storage helper. `world-door-gates.test.ts` also checks that `walkToZone` starts an auto-walk only for a room on the map, and `meetup-detail-go-to.test.tsx` checks when the event view shows "Đi tới". It also checks that walking into a room shows a shared rhythm started earlier. `world-auto-walk.test.ts` walks the client model's path against a real `SpaceSim`. `space-hud.test.tsx` renders the HUD pieces to static markup and checks their CSS. `chat-multi-image.test.tsx` checks the multi-select composer, image-only send state, one-image and grid bubble layouts, and the DM upload control. `direct-message-route.test.ts` checks profile link construction and query parsing; `profile-message-action.test.tsx` checks the profile action states. `go-to-route.test.ts` checks the `?goToMeetup=` link of an event reminder; `push/service-worker.test.ts` checks its push action. `time-zone-options.test.ts` checks the settings time zone list is exactly `TIMEZONES`, each accepted by `UpdateUserSettingsRequest`, with GMT offset labels. `explore-join-state.test.ts` checks which buttons an Explore card shows (member, join, approval). `focus-board.test.ts` checks the day and week rows of the focus time board; `settings-focus-board.test.tsx` renders the board and switches between days and weeks. Run with `bun test` inside `apps/web`. `notifications/` covers notification mapping, toast suppression, query-cache updates and mocked REST calls. `economy/` covers the wallet and fund caches on `wallet:changed` and the HUD wallet and fund chips.

`reaction-summary.test.tsx` covers the names of who reacted under posts and comments and their reload after reacting.

`table-tennis-dialog.test.tsx`, `table-tennis-guide.test.tsx` and `table-tennis-spectator.test.tsx` render the table tennis dialog, the guide with its local practice, and the spectator view with its watch flow.

`meetup-attendance.test.tsx` covers the attendance list of a finished event, its occurrence parameter, the events that do not count attendance and the retry.

`meetup-minutes.test.tsx` covers the minutes section of an event before, at and after its start, and the overlay name; `meetup-dialog-minutes.test.tsx` covers the switch in the event dialog (F-COL-03).

`recap.test.ts` covers the link of a recap and its notification; `recap-dialog.test.tsx` covers editing and posting a draft, the recap someone else posted, and the button of a finished event (F-SOC-05).

`push/web-push.test.ts` covers Web Push support, browser state and VAPID key conversion.

`npc-dialog-proposal.test.tsx` closes and reopens the NPC dialog: a calendar proposal card stays, and a confirmed one stays confirmed.

`join-request.test.tsx` covers asking to join, cancelling, and the admin tab that waits for the server (F-ADM-03).

`camera-background.test.ts` covers the stored camera background, its image files and switching itself off (F-MED-04).

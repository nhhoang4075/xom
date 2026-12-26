# Zone

Purpose: Zones inside a space: who may enter, occupancy, locks, knocks, chat, access and settings changes. Part of the pure simulation (see `../README.md`).

## Files

| File | Role | Non-obvious knowledge |
| --- | --- | --- |
| `zone-entry.ts` | Whether a subject may enter a zone | Shared by the avatar step, zone sync, spawn and the door gates. A knock pass is valid for entry while `now` is before its expiry; an occupant must unlock before leaving a locked zone. While a recording runs in the zone, someone outside who has not agreed to it is refused with reason `recording` (spec/04 §11a, `../recorder/README.md`). |
| `zone-occupancy.ts` | Zone enter and exit | Entering sends `zone:entered` (the entrant also gets the context) and the zone chat history, and the consent request when a recording is waiting for an answer. Leaving drops the pass; a locked zone unlocks when empty or when no occupant can unlock it, and its knocks are cancelled. |
| `zone-meetup.ts` | Zones reserved by an event (F-CAL-05) | `liveReservation` finds the reservation whose `startsAt <= now < endsAt`; `zone-entry.ts` uses it so that only the host, invitees and Owner/Admin enter during an `invited` event (others get `zone:blocked` with `reserved`, no knock), and the host and invitees pass a locked door with `via: meetup_guest`. Someone already inside when the event starts stays. `advanceMeetups` runs on every tick and in `SpaceSim.setReservations`: it sends `meetup:started` (again to the people whose view of a live event changed) and `meetup:ended`, keeps `activeMeetups` current and sets the `in_meetup` activity when no other activity is set. The zone keeps its own name. `activeMeetups` holds full reservations and never leaves the sim as is: every message goes through `meetupSeenBy`, which nulls `title` and `hostId` for people without `meetup.view`. `setRole` in `zone-access.ts` sends the new view after a role change. |
| `zone-occupants.ts` | `occupantsOf` | Separate so that chat and occupancy do not import each other. |
| `zone-access.ts` | Zone access and role changes | Losing access or a role never moves an avatar that is already inside (spec/02 §2.2): the entry gate stops it only when it tries to come back. |
| `zone-settings.ts` | Zone configuration and area unlock | `zone:configured` and `area:unlocked`. |
| `zone-lock.ts` | Lock and unlock a zone | Permissions come from `rules/permissions.ts`. Members unlock their current zone; Owner/Admin may target a locked zone from outside. Manual unlock cancels the pending knocks. |
| `zone-knock.ts` | Knock, cancel, answer, expiry | The knock goes to the zone occupants and the knocker. An accepted knock grants a pass; expired passes are pruned for avatars outside that zone. |
| `zone-chat.ts` | Chat send, zone history, rate limit | Rate limit history survives leaving while it is still inside the sustained window. |
| `zone-rhythm.ts` | Shared zone rhythm (`25_5`, `50_10`) | Handles `rhythm:start`/`stop`/`join`/`leave`, starts or updates participants' focus sessions on the shared cycle, broadcasts `rhythm:state`, retains an empty zone's rhythm for the Redis 10-minute TTL, and updates phase transitions on tick. |

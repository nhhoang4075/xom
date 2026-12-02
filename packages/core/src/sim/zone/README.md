# Zone

Purpose: Zones inside a space: who may enter, occupancy, locks, knocks, chat, access and settings changes. Part of the pure simulation (see `../README.md`).

## Files

| File | Role | Non-obvious knowledge |
| --- | --- | --- |
| `zone-entry.ts` | Whether a subject may enter a zone | Shared by the avatar step, zone sync, spawn and the door gates. A knock pass is valid while `now` is before its expiry. |
| `zone-occupancy.ts` | Zone enter and exit | Entering sends `zone:entered` (the entrant also gets the context) and the zone chat history. Leaving drops the pass; an emptied locked zone unlocks and its knocks are cancelled. |
| `zone-occupants.ts` | `occupantsOf` | Separate so that chat and occupancy do not import each other. |
| `zone-access.ts` | Zone access and role changes | Losing access or a role never moves an avatar that is already inside (spec/02 §2.2): the entry gate stops it only when it tries to come back. |
| `zone-settings.ts` | Zone configuration and area unlock | `zone:configured` and `area:unlocked`. |
| `zone-lock.ts` | Lock and unlock a zone | Permissions come from `rules/permissions.ts`. Manual unlock cancels the pending knocks. |
| `zone-knock.ts` | Knock, cancel, answer, expiry | The knock goes to the zone occupants and the knocker. An accepted knock grants a pass; expired passes are pruned for avatars outside that zone. |
| `zone-chat.ts` | Chat send, zone history, rate limit | Rate limit history survives leaving while it is still inside the sustained window. |

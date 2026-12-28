# packages/core/test/rules

Tests of the rule modules in `packages/core/src/rules/`: one file for each module except `limits.ts` and `index.ts`.

## Files

| File | Covers |
| --- | --- |
| `backoff.test.ts` | `fullJitterDelay`: waits 0..min(30 s, 500 ms x 2^n) (spec/04 section 2). |
| `board-page.test.ts` | The 30-page limit, the 1 to 60 character name after trimming, the copy name `<name> (bản sao)` that still fits 60 characters, and `Trang 1`. |
| `emote.test.ts` | F-WLD-12: the six keys of spec/13 §2 in key order, only listed keys accepted, and the `emote:send` contract rate of 1 per second. |
| `files.test.ts` | Allowed types and matching extensions, the magic bytes of each type, 1 GB and 3 GB from level 3, the 30-day restore window, and `Content-Disposition` with a Vietnamese name. |
| `presence.test.ts` | `canSeePresence`: every audience, default `friends`, unknown values hidden; `canSeePresenceSpaceName`: a private space keeps its name from non-members. |
| `dm.test.ts` | `decideDm`: default is `shared_spaces` (spec/02 privacy.dmFrom). |
| `economy.test.ts` | `focusReward`: 1 Xu per 5 minutes in the first 3 hours. |
| `focus.test.ts` | Focus session state machine: check-in after 60 minutes; answering continues the session. |
| `gathering.test.ts` | `detectGatherings`: 3 people for 30 minutes is a gathering. |
| `join-request.test.ts` | `joinRequestRetryAfterMs`: 24 hours from the rejection, to the millisecond. |
| `look.test.ts` | `fnv1a` matches the published 32-bit FNV-1a vectors; a default look only uses free styles. |
| `media.test.ts` | `MEDIA_TOKEN_TTL_SECONDS` is 3600; `canPublishInZone` for talk, quiet and stage; `isCameraBackgroundTooSlow` around 24 FPS. |
| `meetup.test.ts` | Meetup status, 10-minute reminder, duration and overlapping times. |
| `recap.test.ts` | When a focus session earns a recap, durations and the suggested text. |
| `meetup-minutes.test.ts` | The id of an occurrence and when it has minutes. |
| `permissions.test.ts` | `can`: every action returns a boolean for every role. |
| `posts.test.ts` | `canReadPost`: the author always reads their own post. |
| `progression.test.ts` | `userLevel`: threshold 50 x n x (n - 1). |
| `space-timezone.test.ts` | Spec/02 §6.5 values: a change at 10:00 in Ho Chi Minh City takes effect at 00:00 the next day there; 25- and 23-hour days in New York; one change per day; asking again for the chosen value is free. |
| `radio-audio.test.ts` | MP3 frame duration, MP4 movie duration, and bounds checks. |
| `radio-playlist.test.ts` | Playhead preservation, removal and looping behavior. |
| `purchase.test.ts` | `vote`: a purchase over 500 needs a vote. |
| `quest.test.ts` | Space quest: only people with contribution above 0 take part. |
| `recorder.test.ts` | F-MED-11 recording permissions, changing occupants, newcomer consent, expiry and automatic stop. |
| `streak.test.ts` | Streak: day qualification. |
| `time.test.ts` | `Asia/Ho_Chi_Minh` (UTC+7, no daylight saving): 23:59 is still the same day, 00:00 starts a new day. |
| `zone.test.ts` | Knock: expires after 60 seconds. |

## Testing

Run with `bun test` in `packages/core`.

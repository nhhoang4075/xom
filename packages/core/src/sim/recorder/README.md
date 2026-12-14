# Recorder

Purpose: the in-memory part of the zone recorder (F-MED-11, spec/04 §11a): asking, consent, the newcomer gate, stopping and the `recorders` of `space:snapshot`. Part of the pure simulation (see `../README.md`). It never calls the `Recorder` port and never reads the database: `world` does that, and tells the simulation what happened.

## Files

| File | Role | Non-obvious knowledge |
| --- | --- | --- |
| `recorder-types.ts` | `RecordingRuntime`, `RecordingFact`, the snapshot DTO and lookups | One runtime per recorder (`SimState.recordings`, keyed by `spaceItemId`), so at most one live recording per recorder. Phases: `pending` (waiting for consent), `starting` (everyone agreed, `world` is starting the egress), `recording`, `stopping` (`world` is stopping the egress). `pending` and `starting` are shown as `status: pending`, `recording` and `stopping` as `recording`. `RecordingFact` is the work for `world`: `recording_requested`, `recording_cancelled`, `recording_start_requested`, `recording_stop_requested`. |
| `recorder-ask.ts` | `requestRecording`, `answerRecording`, `offerRecording`, `onEnterZoneRecording` | `requestRecording` gets the recorder item from `world` (read from the database: its zone and whether the asker hosts an event running in it) and checks the asker stands in that zone, may ask (`canRequestRecording`, never a visitor) and that the recorder has no live recording. The asker counts as agreeing. `consent_requested` goes to everyone in the zone with `expiresAt = now + 60 s`. One refusal from someone in the zone cancels with `declined`. After the start nobody in the zone can withdraw. A newcomer who is blocked gets an offer valid for 60 s (`offerRecording`); `accept: true` is remembered for this recording, `false` only drops the offer. Someone who walks into the zone while consent is pending gets the request too (`onEnterZoneRecording`). |
| `recorder-flow.ts` | `evaluateConsent`, `cancelPending`, `beginStarting`, `beginStop`, `pushRecorderState` | `evaluateConsent` applies `recordingConsent` (`rules/recorder.ts`) to the current occupants: start, or cancel with `declined`, `expired` or `emptied`. |
| `recorder-run.ts` | `stopRecording`, `advanceRecordings`, `recordingStarted`, `finishRecording` | `stopRecording` allows the starter and Owner/Admin (`canStopRecording`) and only while `recording`. `advanceRecordings` runs on every tick: consent expiry, and `recordingAutoStop` (`emptied`, or `time_limit` at exactly 2 hours after `startedAt`). `recordingStarted` turns the REC light on after `world` stored the egress. `finishRecording` removes the runtime and sends `recorder:state {recording: null, reason}`; `world` calls it after a stop, a failed start, or when LiveKit ended the recording early (`limit_reached`, `failed`). |

## Notes

- While the phase is `starting`, `recording` or `stopping`, `entryDecision` (`../zone/zone-entry.ts`) refuses a person outside the zone who has not agreed to this recording with reason `recording` and `canKnock: false`. A zone door stays shut for that person, like for any refused entry.
- The money part of `spec/02` §3 is not built (project owner decision); there is no fund check here.

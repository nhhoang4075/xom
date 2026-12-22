# lib/recording

Purpose: data access for the "Bản ghi" panel and speaker selection rules for the recording layout.

| File | Does |
| --- | --- |
| `recording-source.ts` | Lists recordings with their contract status and deletes them through `api` |
| `main-speaker.ts` | Picks the main speaker of the recording layout (hold time) and folds the camera strip into a fixed number of tiles |

The "Bản ghi" panel gets inline playback URLs from `getRecordingPlayback`. The development-only recording layout page uses its own fixture until the LiveKit-connected route is built.

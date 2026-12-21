# lib/recording

Purpose: what the "Bản ghi" panel and the recording layout page need that is not in the REST client yet.

| File | Does |
| --- | --- |
| `recording-source.ts` | The one seam between the panel and the data: list, playback URL, delete. The real calls go through `api`. With `?recordingDemo` (development only) it serves the fixtures instead |
| `recording-demo-fixtures.ts` | Fake rows with a processing state, for the demo only |
| `main-speaker.ts` | Picks the main speaker of the recording layout (hold time) and folds the camera strip into a fixed number of tiles |

Waiting for the contract of issue #482: the processing state and the inline playback URL are not in `RecordingDto`, and the recording layout page (`app/design/recording-layout`) does not join LiveKit yet. Each place is marked `TODO(spec/05 §8)`.

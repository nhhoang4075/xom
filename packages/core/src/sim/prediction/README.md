# Prediction

Purpose: Client-side simulation: predicting the own avatar, estimating the server tick and choosing the input lead. Part of the pure simulation (see `../README.md`).

## Files

| File | Role | Non-obvious knowledge |
| --- | --- | --- |
| `prediction.ts` | `AvatarPredictor` | The client's own avatar moves at once and is reconciled with the server; its facing and walking state come from the local input too (`facing`, `moving`). If the server position differs by more than `SNAP_ERROR_PX` (one tile, 32 px), the avatar snaps; smaller errors fade out with time constant `CORRECTION_TAU_MS` (100 ms). Keeps at most 60 recorded ticks of input history (`MAX_HISTORY`). The predictor keeps the elevation too: `reset` and `reconcile` take the server elevation (last argument, default 0) and the replay walks through stairs like the server step. |
| `clock-sync.ts` | `ClockSync` | Estimates the server clock offset from pong samples (window of 4, smoothing gain 0.3) and the tick phase. A check runs at most 5 ticks; if more are due, it resyncs. |
| `lead-controller.ts` | `LeadController` | How many ticks ahead the client sends inputs: starts at 3, range 1 to 12. Goes up immediately when the server reports late inputs; goes down after 10 consecutive pongs with slack above 3 ticks. |

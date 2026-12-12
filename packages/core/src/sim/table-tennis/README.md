# Table tennis

Casual two-player table tennis at a map table (spec/04 §10a), stepped by `SpaceSim` at 15 Hz and held in memory. No Xu, XP or match history.

| File | Role | Non-obvious knowledge |
| --- | --- | --- |
| `table-tennis.ts` | `TableTennis`: seats, match phases, serve, swings, scoring, pause and expiry | The server serves with `table_tennis:swing` or after `SERVE_TIMEOUT_MS` (5 s) with `spin = 0`; while waiting the ball follows the server's paddle. A swing opens `SWING_WINDOW_MS` (240 ms) and blocks further swings for `SWING_COOLDOWN_MS` (350 ms); each accepted swing raises `swingSeq`, and a return uses up the window. `rally` counts returns and resets at each point; `lastBounce.seq` grows with every bounce. |
| `rally.ts` | Ball and paddle physics: `servePosition`, `serve`, `stepBall`, `stepPaddle`, `rallySpeed`, `shotOf` | A covered ball (`|offset| <= 1`) is always returned. Inside a swing window, `|offset| <= 0.75` smashes at `rallySpeed × 1.38` (at most 124) on a 70-unit apex landing at 88% of the remaining length; the edge adds 15%; otherwise a 150-unit apex landing at 75%. The rally speed is 46 plus 2 per return, at most 94. Each shot computes its own gravity from its apex and flight time, so the ball clears the net above 24 and bounces once on the far half (62% restitution). Spin is the swing's spin plus the paddle's sideways speed / 170, adds `spin × 2.8` to `dx` each tick, and is multiplied by -0.5 at a sideline. |

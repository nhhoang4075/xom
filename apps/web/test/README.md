# Web tests

Tests of the web app that need no browser. `world-door-gates.test.ts` compares the client's `WorldModel` with a real `SpaceSim` for door states, zone access and rubber banding. `own-avatar-prediction.test.ts` and `client-logic.test.ts` cover prediction and the model. `media-session.test.ts` and `stored-state.test.ts` cover the media session (with the fake client) and the storage helper. `world-auto-walk.test.ts` walks the client model's path against a real `SpaceSim`. Run with `bun test` inside `apps/web`.

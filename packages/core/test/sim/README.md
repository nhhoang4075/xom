# Simulation tests

Tests of `packages/core/src/sim`. `door-gates.test.ts` runs `SpaceSim` on the `team_office` map and checks door gates, hooks and door bindings against the door and zone names and positions of the owner's design data. `obstacle-blocks.test.ts` checks `obstacleBlocks` per door state against `createMap().overlapsObstacle`. `space-sim.test.ts`, `prediction.test.ts`, `movement.test.ts`, `shapes.test.ts` and `clock-sync.test.ts` cover the rest of the folder; `maps/` covers the drawn map. Run with `bun test` inside `packages/core`.

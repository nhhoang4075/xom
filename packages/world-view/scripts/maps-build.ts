// Writes packages/world-view/src/maps/team-office.render.json from the owner's drawn design files.
// Run: bun run maps:build (from the repo root) or bun run scripts/maps-build.ts
// Inputs: design/world-layout.team_office.compact.json, design/collision.team_office.json
import { join } from "node:path";
import {
  buildTeamOfficeRender,
  type TeamOfficeCollision,
  type TeamOfficeLayout,
} from "#src/maps/build-team-office-render.ts";
import { formatRenderMap } from "#src/maps/format-render-map.ts";

const repoRoot = join(import.meta.dir, "../../..");
const layout = (await Bun.file(
  join(repoRoot, "design/world-layout.team_office.compact.json"),
).json()) as TeamOfficeLayout;
const collision = (await Bun.file(
  join(repoRoot, "design/collision.team_office.json"),
).json()) as TeamOfficeCollision;

const map = buildTeamOfficeRender(layout, collision);
const out = join(import.meta.dir, "../src/maps/team-office.render.json");
await Bun.write(out, formatRenderMap(map));
console.log(
  `wrote ${out} (${map.walls.tiles.length} distinct wall tiles, ${map.floor.tiles.length} floor, ${map.floorShadows.tiles.length} shadow)`,
);

import { join } from "node:path";
import { buildTeamOfficePlacement } from "#src/maps/build-team-office-placement.ts";
import {
  buildTeamOfficeRender,
  type TeamOfficeCollision,
  type TeamOfficeExport,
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

const exported = (await Bun.file(
  join(repoRoot, "design/collision-export.team_office.json"),
).json()) as TeamOfficeExport;

const map = buildTeamOfficeRender(layout, collision, exported);
const out = join(import.meta.dir, "../src/maps/team-office.render.json");
await Bun.write(out, formatRenderMap(map));
const placementOut = join(repoRoot, "packages/core/src/sim/maps/team-office.placement.json");
await Bun.write(placementOut, JSON.stringify(buildTeamOfficePlacement(layout, map)));
const formatPlacement = Bun.spawn(["bun", "x", "--no-install", "biome", "format", "--write", placementOut], {
  cwd: repoRoot,
  stdout: "inherit",
  stderr: "inherit",
});
if ((await formatPlacement.exited) !== 0) throw new Error("Failed to format the placement map.");
console.log(
  `wrote ${out} (${map.walls.tiles.length} distinct wall tiles, ${map.floor.tiles.length} floor, ${map.floorShadows.tiles.length} shadow, ${map.items.length} items of ${map.itemKinds.length} kinds)`,
);

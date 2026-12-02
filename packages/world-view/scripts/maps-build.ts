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

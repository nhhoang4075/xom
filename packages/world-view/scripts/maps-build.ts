import { join } from "node:path";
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

const exportedAll = (await Bun.file(
  join(repoRoot, "design/collision-export.team_office.json"),
).json()) as TeamOfficeExport;
const exported = { ...exportedAll, items: exportedAll.items.filter((item) => !item.virtual) };

const map = buildTeamOfficeRender(layout, collision, exported);
const out = join(import.meta.dir, "../src/maps/team-office.render.json");
await Bun.write(out, formatRenderMap(map));
console.log(
  `wrote ${out} (${map.walls.tiles.length} distinct wall tiles, ${map.floor.tiles.length} floor, ${map.floorShadows.tiles.length} shadow, ${map.items.length} items of ${map.itemKinds.length} kinds)`,
);

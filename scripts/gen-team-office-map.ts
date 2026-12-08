import { join } from "node:path";
import { buildTeamOfficeData, TEAM_OFFICE_DATA_HEADER } from "./team-office-data.ts";

const root = join(import.meta.dir, "..");
const layout = await Bun.file(join(root, "design/world-layout.team_office.compact.json")).json();
const exported = await Bun.file(join(root, "design/collision-export.team_office.json")).json();

await Bun.write(
  join(root, "packages/core/src/sim/maps/team-office.data.ts"),
  `${TEAM_OFFICE_DATA_HEADER}${JSON.stringify(buildTeamOfficeData(layout, exported), null, 1)} as TeamOfficeData;\n`,
);

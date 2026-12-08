import type { MapData } from "#src/sim/map.ts";
import { TEAM_OFFICE_MAP_DATA } from "#src/sim/maps/team-office.ts";
import { TEST_MAP_DATA } from "#src/sim/test-map.ts";

function withOpenZones(map: MapData): MapData {
  return { ...map, zones: map.zones.map((zone) => ({ ...zone, privacy: "open" })) };
}

const TEAM_OFFICE_TEMPLATE_MAP = withOpenZones(TEAM_OFFICE_MAP_DATA);
const FALLBACK_TEMPLATE_MAP = withOpenZones(TEST_MAP_DATA);

export function templateMap(templateKey: string): MapData {
  return templateKey === "team_office" ? TEAM_OFFICE_TEMPLATE_MAP : FALLBACK_TEMPLATE_MAP;
}

import { COFFEE_RADIO } from "#src/sim/coffee-radio.ts";
import type { MapData, TemplateBuiltinItem } from "#src/sim/map.ts";
import { TEAM_OFFICE_DATA } from "#src/sim/maps/team-office.data.ts";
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

export function templateBuiltinItems(templateKey: string): readonly TemplateBuiltinItem[] {
  // TODO(spec/12 §4.5; issue #285): club_house, class_hall and cozy_house have no drawn map yet, so no built-in items
  return templateKey === "team_office" ? [...TEAM_OFFICE_DATA.builtinItems, COFFEE_RADIO] : [];
}

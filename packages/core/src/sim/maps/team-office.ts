import type { InteractTrigger } from "@xom/protocol/world";
import type { InteractableFunction, MapInteractable } from "#src/sim/interactable.ts";
import type { MapData, MapDoor, MapObstacle, MapSurface } from "#src/sim/map.ts";
import { TEAM_OFFICE_DATA, type TeamOfficeData } from "#src/sim/maps/team-office.data.ts";
import { colliderShapes, type PlacedShape, placeShape, placeShapes } from "#src/sim/shapes.ts";

const PRESS_ITEMS: Readonly<Record<string, InteractableFunction>> = {
  item_09: "whiteboard",
  item_17: "recorder",
  item_12: "cabinet",
};

const zoneId = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;

export function buildTeamOfficeMap(): MapData {
  return buildTeamOfficeMapFrom(TEAM_OFFICE_DATA);
}

export function buildTeamOfficeMapFrom(d: TeamOfficeData): MapData {
  const obstacles: MapObstacle[] = [];
  const triggers = new Map<string, PlacedShape[]>();
  const kinds = new Map<string, InteractTrigger>();
  const liftOf = new Map<string, number>();
  const interactables: MapInteractable[] = [];
  const surfaces: MapSurface[] = (d.surfaces ?? []).map(({ elevation, shape }) => ({ elevation, shape }));

  for (const kind of d.walls)
    for (const [x, y] of kind.cells)
      for (const shape of placeShapes(colliderShapes(kind.colliders, "default"), { x, y }))
        obstacles.push({ shape });

  for (const item of d.items) {
    const lift = item.elevation ? { elevation: item.elevation } : {};
    const fn = item.tableTennisKey ? "table_tennis" : PRESS_ITEMS[item.key];
    if (fn !== undefined)
      interactables.push({
        interactableKey: item.tableTennisKey ?? `${item.key}@${item.at.x},${item.at.y}`,
        function: fn,
        shapes: placeShapes(item.interact, item.at),
        ...lift,
        ...(item.templateObjectKey === undefined ? {} : { templateObjectKey: item.templateObjectKey }),
      });
    if (item.doorKey === undefined) {
      for (const shape of placeShapes(item.colliders.default, item.at)) obstacles.push({ shape, ...lift });
      continue;
    }
    for (const shape of placeShapes(colliderShapes(item.colliders, "default"), item.at))
      obstacles.push({ shape, doorKey: item.doorKey, when: "closed", ...lift });
    for (const shape of placeShapes(colliderShapes(item.colliders, "open"), item.at))
      obstacles.push({ shape, doorKey: item.doorKey, when: "open", ...lift });
    const list = triggers.get(item.doorKey) ?? [];
    for (const s of item.interact) list.push(placeShape(s, item.at));
    triggers.set(item.doorKey, list);
    if (!kinds.has(item.doorKey)) kinds.set(item.doorKey, item.trigger ?? "auto");
    if (item.elevation && !liftOf.has(item.doorKey)) liftOf.set(item.doorKey, item.elevation);
  }
  for (const s of d.surfaces ?? []) if (s.solid) obstacles.push({ shape: s.shape });

  const bindings = new Map(d.doors.map((b) => [b.doorKey, b]));
  const doors: MapDoor[] = [...triggers].map(([doorKey, t]) => {
    const binding = bindings.get(doorKey);
    if (!binding) throw new Error(`team_office: door ${doorKey} has no binding in the generated data`);
    return {
      doorKey,
      triggers: t,
      trigger: kinds.get(doorKey),
      areaKey: binding.areaKey,
      zoneKey: binding.zoneKey,
      ...(liftOf.has(doorKey) ? { elevation: liftOf.get(doorKey) } : {}),
    };
  });
  return {
    mapKey: d.mapKey,
    width: d.width,
    height: d.height,
    rows: d.rows,
    zones: d.zones.map((z, i) => ({ ...z, zoneId: zoneId(i + 1) })),
    areas: d.areas.map((a) => ({ ...a, unlocked: false })),
    spawns: d.spawns,
    obstacles,
    doors,
    interactables,
    ...(surfaces.length > 0 ? { surfaces } : {}),
    ...(d.stairs?.length ? { stairs: d.stairs } : {}),
  };
}

export const COFFEE_RADIO_TABLE_KEY = "item_64";

export function coffeeRadioDrawnReach(d: TeamOfficeData = TEAM_OFFICE_DATA): readonly PlacedShape[] {
  const table = d.items.find((item) => item.key === COFFEE_RADIO_TABLE_KEY);
  return table ? placeShapes(table.interact, table.at) : [];
}

export const TEAM_OFFICE_MAP_DATA: MapData = buildTeamOfficeMap();

import { join } from "node:path";
import { placeShape } from "@xom/core/sim/shapes";
import { deriveDoorBindings } from "./door-binding.ts";
import { extendGateThroughOpening } from "./gate-opening.ts";

const root = join(import.meta.dir, "..");
const layout = await Bun.file(join(root, "design/world-layout.team_office.compact.json")).json();
const exported = await Bun.file(join(root, "design/collision-export.team_office.json")).json();

type Rect = { x: number; y: number; w: number; h: number };
const rows: string[][] = (layout.walls as string[]).map((r) => r.split(""));
for (const r of rows) r.fill(".");
for (const v of layout.void as Rect[])
  for (let y = v.y; y < v.y + v.h; y++) for (let x = v.x; x < v.x + v.w; x++) (rows[y] as string[])[x] = "#";

const rect = (r: Rect) => ({ tx: r.x, ty: r.y, tw: r.w, th: r.h });
const strip = (k: string) => k.slice(k.indexOf(":") + 1);

const data = {
  mapKey: "team_office",
  width: layout.size[0] as number,
  height: layout.size[1] as number,
  rows: rows.map((r) => r.join("")),
  zones: (layout.zones as (Rect & { key: string; title: string; mode: string; privacy: string })[]).map(
    (z) => ({ mapKey: strip(z.key), name: z.title, privacy: z.privacy, mode: z.mode, rect: rect(z) }),
  ),
  areas: (layout.areas as { key: string; bounds: Rect; gate: Rect }[]).map((a) => ({
    areaKey: strip(a.key),
    bounds: rect(a.bounds),
    gates: [rect(a.gate)],
  })),
  spawns: (layout.spawns as { x: number; y: number }[]).map((s) => ({ tx: s.x, ty: s.y })),
  hitbox: exported.hitbox as { w: number; h: number },
  walls: (exported.walls as { key: string; colliders: unknown; cells: { x: number; y: number }[] }[]).map(
    (w) => ({ key: w.key, colliders: w.colliders, cells: w.cells.map((c) => [c.x, c.y]) }),
  ),
  items: (
    exported.items as {
      key: string;
      at: { x: number; y: number };
      colliders: { default: unknown[] };
      interact: unknown[];
      trigger?: string;
      pieces: { door?: string }[];
    }[]
  )
    .map((i) => ({
      key: i.key,
      at: i.at,
      colliders: i.colliders,
      interact: i.interact,
      trigger: i.trigger,
      doorKey: i.pieces.find((p) => p.door)?.door,
    }))
    .filter((i) => i.colliders.default.length > 0 || i.interact.length > 0 || i.doorKey !== undefined),
};

const exportedItems = data.items as { doorKey?: string; at: { x: number; y: number }; interact: unknown[] }[];
const doorTriggers = new Map<string, ReturnType<typeof placeShape> | undefined>();
for (const item of exportedItems) {
  if (item.doorKey === undefined || doorTriggers.has(item.doorKey)) continue;
  const first = item.interact[0] as Parameters<typeof placeShape>[0] | undefined;
  doorTriggers.set(item.doorKey, first ? placeShape(first, item.at) : undefined);
}
const wallShapes = (
  exported.walls as {
    colliders: { default: Parameters<typeof placeShape>[0][] };
    cells: { x: number; y: number }[];
  }[]
).flatMap((w) => w.cells.flatMap((c) => w.colliders.default.map((s) => placeShape(s, c))));
for (const area of data.areas) area.gates = area.gates.map((g) => extendGateThroughOpening(g, wallShapes));
const doorBindings = deriveDoorBindings(
  [...doorTriggers].map(([doorKey, trigger]) => ({ doorKey, trigger })),
  data.areas,
  data.zones,
);
const dataWithDoors = { ...data, doors: doorBindings };

const header = `import type { ColliderStates, CollisionShape, InteractTrigger } from "@xom/protocol/world";
import type { MapAreaData, MapZoneData, TileRect } from "#src/sim/map.ts";

export interface TeamOfficeWallKind {
  key: string;
  colliders: ColliderStates;
  cells: readonly (readonly [number, number])[];
}

export interface TeamOfficeItem {
  key: string;
  at: { x: number; y: number };
  colliders: ColliderStates;
  interact: readonly CollisionShape[];
  trigger?: InteractTrigger;
  doorKey?: string;
}

export interface TeamOfficeDoorBinding {
  doorKey: string;
  areaKey: string | null;
  zoneKey: string | null;
}

export interface TeamOfficeData {
  mapKey: string;
  width: number;
  height: number;
  rows: readonly string[];
  zones: readonly Pick<MapZoneData, "mapKey" | "name" | "privacy" | "mode" | "rect">[];
  areas: readonly (Pick<MapAreaData, "areaKey"> & { bounds: TileRect; gates: readonly TileRect[] })[];
  spawns: readonly { tx: number; ty: number }[];
  hitbox: { w: number; h: number };
  walls: readonly TeamOfficeWallKind[];
  items: readonly TeamOfficeItem[];
  doors: readonly TeamOfficeDoorBinding[];
}

export const TEAM_OFFICE_DATA: TeamOfficeData = `;
await Bun.write(
  join(root, "packages/core/src/sim/maps/team-office.data.ts"),
  `${header}${JSON.stringify(dataWithDoors, null, 1)} as TeamOfficeData;\n`,
);

// Generates packages/core/src/sim/maps/team-office.data.ts from the owner's drawn design data.
// Run: bun run scripts/gen-team-office-map.ts
// Inputs: design/world-layout.team_office.compact.json, design/collision-export.team_office.json
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const layout = await Bun.file(join(root, "design/world-layout.team_office.compact.json")).json();
const exported = await Bun.file(join(root, "design/collision-export.team_office.json")).json();

type Rect = { x: number; y: number; w: number; h: number };
const rows: string[][] = (layout.walls as string[]).map((r) => r.split(""));
// Walls are blocked by their drawn shapes (spec/12 §4.3a), not by tiles. Only the void outside the building blocks by tile.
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
  // Items without a collider and without a door do not block, so they are left out.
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
    .filter((i) => i.colliders.default.length > 0 || i.doorKey !== undefined)
    .map((i) => (i.doorKey === undefined ? { ...i, doorKey: undefined } : i)),
};

const header = `/**
 * GENERATED FILE. Do not edit by hand.
 * Source: design/world-layout.team_office.compact.json and design/collision-export.team_office.json.
 * Regenerate: bun run scripts/gen-team-office-map.ts
 * Shapes are in world px relative to the item or wall-cell bottom-left (x right, y up); \`at\` and wall cells are map positions (origin top-left, y down).
 */
import type { ColliderStates, CollisionShape, InteractTrigger } from "@xom/protocol/world";
import type { MapAreaData, MapZoneData, TileRect } from "#src/sim/map.ts";

/** A drawn wall kind: shared collider and every cell where it is placed (cell bottom-left in map px). */
export interface TeamOfficeWallKind {
  key: string;
  colliders: ColliderStates;
  cells: readonly (readonly [number, number])[];
}

/** A drawn item instance; \`doorKey\` is set for doors. */
export interface TeamOfficeItem {
  key: string;
  at: { x: number; y: number };
  colliders: ColliderStates;
  interact: readonly CollisionShape[];
  trigger?: InteractTrigger;
  doorKey?: string;
}

/** Raw team_office map data. */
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
}

export const TEAM_OFFICE_DATA: TeamOfficeData = `;
await Bun.write(
  join(root, "packages/core/src/sim/maps/team-office.data.ts"),
  `${header}${JSON.stringify(data, null, 1)} as TeamOfficeData;\n`,
);

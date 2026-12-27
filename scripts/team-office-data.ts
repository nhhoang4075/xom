import { FURNITURE_ITEMS } from "@xom/core/catalog/items";
import { MOVABLE_BUILTIN_ITEM_KEYS } from "@xom/core/rules/item-placement";
import type { ZoneKind } from "@xom/core/sim";
import { type MapStairs, type TemplateBuiltinItem, TILE_PX } from "@xom/core/sim/map";
import { type PlacedShape, placeShape } from "@xom/core/sim/shapes";
import { deriveDoorBindings } from "./door-binding.ts";
import { extendGateThroughOpening } from "./gate-opening.ts";

type Rect = { x: number; y: number; w: number; h: number };

interface LayoutFile {
  walls: string[];
  void: Rect[];
  size: [number, number];
  zones: (Rect & { key: string; title: string; mode: string; privacy: string })[];
  areas: { key: string; bounds: Rect; gate: Rect }[];
  spawns: { x: number; y: number }[];
  items?: { name: string; item: string; tx: number; ty: number; dir?: string; zone?: string }[];
}

export interface ExportedSurface {
  elevation: number;
  shape: PlacedShape;
  blocksGround?: boolean;
}

interface ExportFile {
  hitbox: { w: number; h: number };
  walls: { key: string; colliders: unknown; cells: { x: number; y: number }[] }[];
  items: {
    key: string;
    at: { x: number; y: number };
    colliders: { default: unknown[] };
    interact: unknown[];
    trigger?: string;
    elevation?: number;
    tableTennisKey?: string;
    pieces: { door?: string }[];
  }[];
  surfaces?: ExportedSurface[];
  stairs?: MapStairs[];
}

const DIRS: readonly TemplateBuiltinItem["dir"][] = ["down", "left", "right", "up"];
const BUILTIN_ITEM_KEYS = new Set(FURNITURE_ITEMS.filter((f) => f.builtin).map((f) => f.itemKey));

const ZONE_KIND_BY_KEY: Readonly<Record<string, ZoneKind>> = {
  "meeting-a": "meeting",
  "meeting-b": "meeting",
  focus: "focus",
  pantry: "pantry",
  garden: "garden",
  "event-hall": "event",
};

function zoneKindOf(mapKey: string): ZoneKind {
  const kind = ZONE_KIND_BY_KEY[mapKey];
  if (!kind) throw new Error(`team_office: zone ${mapKey} has no kind`);
  return kind;
}

export function buildBuiltinItems(layout: Pick<LayoutFile, "items" | "zones">): TemplateBuiltinItem[] {
  const zoneKeys = new Set(layout.zones.map((z) => z.key.slice(z.key.indexOf(":") + 1)));
  const seen = new Set<string>();
  return (layout.items ?? []).map((i) => {
    if (seen.has(i.name)) throw new Error(`team_office: built-in item ${i.name} appears twice`);
    seen.add(i.name);
    if (!BUILTIN_ITEM_KEYS.has(i.item))
      throw new Error(
        `team_office: built-in item ${i.name} uses ${i.item}, which is not a builtin catalog item`,
      );
    if (i.zone !== undefined && !zoneKeys.has(i.zone))
      throw new Error(`team_office: built-in item ${i.name} names unknown zone ${i.zone}`);
    const dir = DIRS.find((d) => d === (i.dir ?? "down"));
    if (dir === undefined) throw new Error(`team_office: built-in item ${i.name} has direction ${i.dir}`);
    return { templateObjectKey: i.name, itemKey: i.item, tx: i.tx, ty: i.ty, dir, zoneKey: i.zone ?? null };
  });
}

export function itemTile(at: { x: number; y: number }): { tx: number; ty: number } {
  return { tx: Math.floor(at.x / TILE_PX), ty: Math.ceil(at.y / TILE_PX) - 1 };
}

export function bindTemplateObjects<T extends { at: { x: number; y: number }; interact: unknown[] }>(
  drawn: readonly T[],
  builtinItems: readonly TemplateBuiltinItem[],
): (T & { templateObjectKey?: string })[] {
  const keyOf = new Map<T, string>();
  for (const b of builtinItems) {
    const hits = drawn.filter((d) => {
      const t = itemTile(d.at);
      return d.interact.length > 0 && t.tx === b.tx && t.ty === b.ty;
    });
    if (hits.length > 1)
      throw new Error(`team_office: built-in item ${b.templateObjectKey} matches ${hits.length} drawn items`);
    const [hit] = hits;
    if (hit !== undefined) keyOf.set(hit, b.templateObjectKey);
  }
  return drawn.map((d) => {
    const key = keyOf.get(d);
    return key === undefined ? d : { ...d, templateObjectKey: key };
  });
}

export function withoutMovableItems<T extends { at: { x: number; y: number }; interact: unknown[] }>(
  layout: Pick<LayoutFile, "items">,
  drawn: readonly T[],
): T[] {
  const movable = (layout.items ?? []).filter((i) => MOVABLE_BUILTIN_ITEM_KEYS.has(i.item));
  return drawn.filter((d) => {
    const t = itemTile(d.at);
    return d.interact.length === 0 || !movable.some((m) => m.tx === t.tx && m.ty === t.ty);
  });
}

export function buildTeamOfficeData(layout: LayoutFile, exported: ExportFile) {
  const rows: string[][] = (layout.walls as string[]).map((r) => r.split(""));
  for (const r of rows) r.fill(".");
  for (const v of layout.void as Rect[])
    for (let y = v.y; y < v.y + v.h; y++)
      for (let x = v.x; x < v.x + v.w; x++) (rows[y] as string[])[x] = "#";

  const rect = (r: Rect) => ({ tx: r.x, ty: r.y, tw: r.w, th: r.h });
  const strip = (k: string) => k.slice(k.indexOf(":") + 1);

  const data = {
    mapKey: "team_office",
    width: layout.size[0] as number,
    height: layout.size[1] as number,
    rows: rows.map((r) => r.join("")),
    zones: (layout.zones as (Rect & { key: string; title: string; mode: string; privacy: string })[]).map(
      (z) => ({
        mapKey: strip(z.key),
        name: z.title,
        privacy: z.privacy,
        mode: z.mode,
        kind: zoneKindOf(strip(z.key)),
        rect: rect(z),
      }),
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
    items: bindTemplateObjects(
      withoutMovableItems(layout, exported.items)
        .map((i) => ({
          key: i.key,
          at: i.at,
          colliders: i.colliders,
          interact: i.interact,
          trigger: i.trigger,
          ...(i.tableTennisKey === undefined ? {} : { tableTennisKey: i.tableTennisKey }),
          doorKey: i.pieces.find((p) => p.door)?.door,
          ...(i.elevation !== undefined && i.elevation > 0 ? { elevation: i.elevation } : {}),
        }))
        .filter((i) => i.colliders.default.length > 0 || i.interact.length > 0 || i.doorKey !== undefined),
      buildBuiltinItems(layout),
    ),
    builtinItems: buildBuiltinItems(layout),
  };

  const exportedItems = data.items as {
    doorKey?: string;
    at: { x: number; y: number };
    interact: unknown[];
  }[];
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
  const surfaces = (exported.surfaces ?? []).map((s) => ({
    elevation: s.elevation,
    shape: s.shape,
    solid: s.blocksGround === true,
  }));
  return {
    ...data,
    doors: doorBindings,
    ...(surfaces.length > 0 ? { surfaces } : {}),
    ...(exported.stairs?.length ? { stairs: exported.stairs } : {}),
  };
}

export const TEAM_OFFICE_DATA_HEADER = `import type { ColliderStates, CollisionShape, InteractTrigger } from "@xom/protocol/world";
import type { MapAreaData, MapStairs, MapZoneData, TemplateBuiltinItem, TileRect } from "#src/sim/map.ts";
import type { PlacedShape } from "#src/sim/shapes.ts";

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
  elevation?: number;
  templateObjectKey?: string;
  tableTennisKey?: string;
}

export interface TeamOfficeSurface {
  elevation: number;
  shape: PlacedShape;
  solid: boolean;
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
  zones: readonly Pick<MapZoneData, "mapKey" | "name" | "privacy" | "mode" | "kind" | "rect">[];
  areas: readonly (Pick<MapAreaData, "areaKey"> & { bounds: TileRect; gates: readonly TileRect[] })[];
  spawns: readonly { tx: number; ty: number }[];
  hitbox: { w: number; h: number };
  walls: readonly TeamOfficeWallKind[];
  items: readonly TeamOfficeItem[];
  builtinItems: readonly TemplateBuiltinItem[];
  doors: readonly TeamOfficeDoorBinding[];
  surfaces?: readonly TeamOfficeSurface[];
  stairs?: readonly MapStairs[];
}

export const TEAM_OFFICE_DATA: TeamOfficeData = `;

import { type MapDoor, type SimMap, TILE_PX, type TileRect } from "./map.ts";
import type { EntryVerdict } from "./movement.ts";
import { shapeBounds } from "./shapes.ts";

export interface DoorSubject {
  x: number;
  y: number;
}

export interface DoorZoneSubject extends DoorSubject {
  zoneId: string | null;
}

export type DoorGateVerdict = { open: true } | { open: false; reason: string };

export interface DoorGateContext {
  map: Pick<SimMap, "areas">;
  now: number;
}

export type DoorGate<S extends DoorSubject = DoorSubject> = (
  door: MapDoor,
  subject: S,
  context: DoorGateContext,
) => DoorGateVerdict;

export interface DoorHooks {
  onOpen?: (door: MapDoor) => void;
  onClose?: (door: MapDoor) => void;
}

export interface DoorBinding {
  areaKey: string | null;
  zoneId: string | null;
}

export type DoorBindingMap = Pick<SimMap, "doors" | "areas" | "zones" | "distanceToZonePx">;

export type DoorEntryJudge<S extends DoorSubject> = (subject: S, zoneId: string, now: number) => EntryVerdict;

const OPEN: DoorGateVerdict = { open: true };

const rectContains = (r: TileRect, x: number, y: number) =>
  x >= r.tx * TILE_PX && x < (r.tx + r.tw) * TILE_PX && y >= r.ty * TILE_PX && y < (r.ty + r.th) * TILE_PX;

export function bindDoors(map: DoorBindingMap): ReadonlyMap<string, DoorBinding> {
  const bindings = new Map<string, DoorBinding>();
  for (const door of map.doors) {
    const shape = door.triggers[0];
    if (!shape) {
      bindings.set(door.doorKey, { areaKey: null, zoneId: null });
      continue;
    }
    const b = shapeBounds(shape);
    const cx = (b.left + b.right) / 2;
    const cy = (b.top + b.bottom) / 2;
    const reach = Math.max(b.right - b.left, b.bottom - b.top) / 2;
    const area = map.areas.find((a) => a.gates.some((g) => rectContains(g, cx, cy)));
    let zoneId: string | null = null;
    let best = Number.POSITIVE_INFINITY;
    for (const z of map.zones) {
      const d = map.distanceToZonePx(z.zoneId, cx, cy);
      if (d <= reach && d < best) {
        best = d;
        zoneId = z.zoneId;
      }
    }
    bindings.set(door.doorKey, { areaKey: area?.areaKey ?? null, zoneId });
  }
  return bindings;
}

export function areaDoorGate(bindings: ReadonlyMap<string, DoorBinding>): DoorGate {
  return (door, _subject, context) => {
    const areaKey = bindings.get(door.doorKey)?.areaKey;
    if (areaKey === null || areaKey === undefined) return OPEN;
    const area = context.map.areas.find((a) => a.areaKey === areaKey);
    return area && !area.unlocked ? { open: false, reason: "area_locked" } : OPEN;
  };
}

function zoneDoorGate<S extends DoorZoneSubject>(
  bindings: ReadonlyMap<string, DoorBinding>,
  entry: DoorEntryJudge<S>,
  denies: (reason: Extract<EntryVerdict, { allow: false }>["reason"]) => boolean,
  reason: string,
): DoorGate<S> {
  return (door, subject, context) => {
    const zoneId = bindings.get(door.doorKey)?.zoneId;
    if (zoneId === null || zoneId === undefined || subject.zoneId === zoneId) return OPEN;
    const verdict = entry(subject, zoneId, context.now);
    return !verdict.allow && denies(verdict.reason) ? { open: false, reason } : OPEN;
  };
}

export function zoneLockDoorGate<S extends DoorZoneSubject>(
  bindings: ReadonlyMap<string, DoorBinding>,
  entry: DoorEntryJudge<S>,
): DoorGate<S> {
  return zoneDoorGate(bindings, entry, (r) => r === "locked", "zone_locked");
}

export function zoneAccessDoorGate<S extends DoorZoneSubject>(
  bindings: ReadonlyMap<string, DoorBinding>,
  entry: DoorEntryJudge<S>,
): DoorGate<S> {
  return zoneDoorGate(bindings, entry, (r) => r !== "locked", "zone_access_denied");
}

export function builtInDoorGates<S extends DoorZoneSubject>(
  map: DoorBindingMap,
  entry: DoorEntryJudge<S>,
): DoorGate<S>[] {
  const bindings = bindDoors(map);
  return [areaDoorGate(bindings), zoneLockDoorGate(bindings, entry), zoneAccessDoorGate(bindings, entry)];
}

export function firstDenial<S extends DoorSubject>(
  gates: readonly DoorGate<S>[],
  door: MapDoor,
  subject: S,
  context: DoorGateContext,
): DoorGateVerdict {
  for (const gate of gates) {
    const verdict = gate(door, subject, context);
    if (!verdict.open) return verdict;
  }
  return OPEN;
}

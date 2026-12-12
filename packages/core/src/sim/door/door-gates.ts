import type { MapDoor, SimMap } from "#src/sim/map.ts";
import type { EntryVerdict } from "#src/sim/movement.ts";

export interface DoorSubject {
  x: number;
  y: number;
  elevation?: number;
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

export type DoorGateMap = Pick<SimMap, "zones">;

export type DoorEntryJudge<S extends DoorSubject> = (subject: S, zoneId: string, now: number) => EntryVerdict;

const OPEN: DoorGateVerdict = { open: true };

export function areaDoorGate(): DoorGate {
  return (door, _subject, context) => {
    if (door.areaKey === null) return OPEN;
    const area = context.map.areas.find((a) => a.areaKey === door.areaKey);
    return area && !area.unlocked ? { open: false, reason: "area_locked" } : OPEN;
  };
}

function zoneDoorGate<S extends DoorZoneSubject>(
  zoneIds: ReadonlyMap<string, string>,
  entry: DoorEntryJudge<S>,
  denies: (reason: Extract<EntryVerdict, { allow: false }>["reason"]) => boolean,
  reason: string,
  allowInside = false,
): DoorGate<S> {
  return (door, subject, context) => {
    const zoneId = door.zoneKey === null ? undefined : zoneIds.get(door.zoneKey);
    if (zoneId === undefined || (allowInside && subject.zoneId === zoneId)) return OPEN;
    const verdict = entry(subject, zoneId, context.now);
    return !verdict.allow && denies(verdict.reason) ? { open: false, reason } : OPEN;
  };
}

export function zoneLockDoorGate<S extends DoorZoneSubject>(
  zoneIds: ReadonlyMap<string, string>,
  entry: DoorEntryJudge<S>,
): DoorGate<S> {
  return zoneDoorGate(zoneIds, entry, (r) => r === "locked", "zone_locked");
}

export function zoneAccessDoorGate<S extends DoorZoneSubject>(
  zoneIds: ReadonlyMap<string, string>,
  entry: DoorEntryJudge<S>,
): DoorGate<S> {
  return zoneDoorGate(zoneIds, entry, (r) => r !== "locked", "zone_access_denied", true);
}

export function builtInDoorGates<S extends DoorZoneSubject>(
  map: DoorGateMap,
  entry: DoorEntryJudge<S>,
): DoorGate<S>[] {
  const zoneIds = new Map(map.zones.map((z) => [z.mapKey, z.zoneId]));
  return [areaDoorGate(), zoneLockDoorGate(zoneIds, entry), zoneAccessDoorGate(zoneIds, entry)];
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

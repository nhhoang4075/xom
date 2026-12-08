import { elevationOf, type SimMap } from "#src/sim/map.ts";
import { footBox } from "#src/sim/movement.ts";
import { pointInShape } from "#src/sim/shapes.ts";
import {
  type DoorGate,
  type DoorGateContext,
  type DoorHooks,
  type DoorSubject,
  firstDenial,
} from "./door-gates.ts";

export interface DoorSync<S extends DoorSubject = DoorSubject> {
  gates?: readonly DoorGate<S>[];
  hooks?: DoorHooks;
  now?: number;
}

type DoorSyncMap = Pick<SimMap, "doors" | "setDoorOpen"> & Partial<Pick<SimMap, "areas" | "isDoorClosedOn">>;

export function syncDoors<S extends DoorSubject = DoorSubject>(
  map: DoorSyncMap,
  subjects: Iterable<S>,
  sync: DoorSync<S> = {},
): void {
  const list = [...subjects];
  const gates = sync.gates ?? [];
  const context: DoorGateContext = { map: { areas: map.areas ?? [] }, now: sync.now ?? 0 };
  for (const door of map.doors) {
    // TODO(spec/12 §4.3): handle press triggers once an interact message exists in spec/04
    if (door.trigger === "press") continue;
    const level = elevationOf(door);
    const near = list.filter((p) => elevationOf(p) === level);
    const open =
      near.some(
        (p) =>
          door.triggers.some((t) => pointInShape(t, p.x, p.y - 1)) &&
          firstDenial(gates, door, p, context).open,
      ) || near.some((p) => map.isDoorClosedOn?.(door.doorKey, footBox(p)));
    if (map.setDoorOpen(door.doorKey, open)) (open ? sync.hooks?.onOpen : sync.hooks?.onClose)?.(door);
  }
}

import { type MapDoor, syncDoors } from "@xom/core/sim";
import type { WorldPoint } from "#src/items/item-geometry.ts";

export class DoorStates {
  readonly doors: readonly MapDoor[];
  private readonly open: Map<string, boolean>;

  constructor(doors: readonly MapDoor[]) {
    this.doors = doors;
    this.open = new Map(doors.map((door) => [door.doorKey, false]));
  }

  setDoorOpen(doorKey: string, open: boolean): boolean {
    const current = this.open.get(doorKey);
    if (current === undefined || current === open) return false;
    this.open.set(doorKey, open);
    return true;
  }

  isOpen(doorKey: string): boolean {
    return this.open.get(doorKey) ?? false;
  }

  follow(footPoints: Iterable<WorldPoint>): void {
    syncDoors(this, footPoints);
  }

  signature(): string {
    return this.doors.map((door) => (this.isOpen(door.doorKey) ? "1" : "0")).join("");
  }
}

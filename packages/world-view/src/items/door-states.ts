import type { MapDoor } from "@xom/core/sim";

export type DoorOpenSource = (doorKey: string) => boolean;

export class DoorStates {
  readonly doors: readonly MapDoor[];
  private readonly known: ReadonlySet<string>;

  constructor(
    doors: readonly MapDoor[],
    private readonly openOf: DoorOpenSource,
  ) {
    this.doors = doors;
    this.known = new Set(doors.map((door) => door.doorKey));
  }

  isOpen(doorKey: string): boolean {
    return this.known.has(doorKey) && this.openOf(doorKey);
  }

  signature(): string {
    return this.doors.map((door) => (this.isOpen(door.doorKey) ? "1" : "0")).join("");
  }
}

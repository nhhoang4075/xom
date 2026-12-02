import type { SimState } from "./sim-types.ts";

export function occupantsOf(state: Pick<SimState, "occupants">, zoneId: string): string[] {
  return [...(state.occupants.get(zoneId) ?? [])];
}

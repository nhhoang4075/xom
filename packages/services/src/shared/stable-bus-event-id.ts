import { sha256Hex } from "#src/shared/hash.ts";

export async function stableBusEventId(sourceId: string, name: string): Promise<string> {
  const hash = await sha256Hex(name);
  return `${sourceId.slice(0, 15)}${hash.slice(0, 3)}-8${hash.slice(3, 6)}-${hash.slice(6, 18)}`;
}

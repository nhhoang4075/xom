export interface SyncElement {
  id: string;
  version: number;
  versionNonce: number;
  index?: string | null;
}

export function isNewer(candidate: SyncElement, current: SyncElement | undefined): boolean {
  if (!current) return true;
  if (candidate.version !== current.version) return candidate.version > current.version;
  return candidate.versionNonce < current.versionNonce;
}

export function newerElements<T extends SyncElement>(
  elements: readonly T[],
  stored: (id: string) => T | undefined,
): T[] {
  return elements.filter((element) => isNewer(element, stored(element.id)));
}

function byIndex(a: SyncElement, b: SyncElement): number {
  const left = a.index ?? "";
  const right = b.index ?? "";
  if (left !== right) return left < right ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function mergeScene<T extends SyncElement>(local: readonly T[], remote: Iterable<T>): T[] {
  const merged = new Map(local.map((element) => [element.id, element]));
  for (const element of remote) if (isNewer(element, merged.get(element.id))) merged.set(element.id, element);
  return [...merged.values()].sort(byIndex);
}

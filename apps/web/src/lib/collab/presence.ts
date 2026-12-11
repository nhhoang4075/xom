export interface LocalPresence {
  getLocalState(): unknown;
  setLocalState(state: Record<string, unknown>): void;
}

export function revivePresence(awareness: LocalPresence): void {
  if (awareness.getLocalState() === null) awareness.setLocalState({});
}

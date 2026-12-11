export interface BoardPresence {
  user?: { userId: string; name: string };
  pointer?: { x: number; y: number; tool: "pointer" | "laser" };
  button?: "up" | "down";
  selected?: Record<string, true>;
}

export interface BoardPeer extends BoardPresence {
  clientId: number;
  user: { userId: string; name: string };
}

export function peersOf(states: ReadonlyMap<number, unknown>, selfClientId: number): BoardPeer[] {
  const peers: BoardPeer[] = [];
  for (const [clientId, state] of states) {
    const presence = state as BoardPresence;
    if (clientId === selfClientId || !presence.user) continue;
    peers.push({ ...presence, user: presence.user, clientId });
  }
  return peers;
}

export function peopleOf(peers: readonly BoardPeer[]): { userId: string; name: string }[] {
  return [...new Map(peers.map((peer) => [peer.user.userId, peer.user])).values()];
}

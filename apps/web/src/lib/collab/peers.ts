import { z } from "zod";

const MAX_NAME = 120;
const MAX_SELECTED = 500;

const User = z.object({ userId: z.uuid(), name: z.string().min(1).max(MAX_NAME) });
const Pointer = z.object({ x: z.number(), y: z.number(), tool: z.enum(["pointer", "laser"]) });
const Button = z.enum(["up", "down"]);
const Selected = z
  .record(z.string(), z.literal(true))
  .refine((value) => Object.keys(value).length <= MAX_SELECTED);

export interface BoardPeer {
  clientId: number;
  user: z.output<typeof User>;
  pointer?: z.output<typeof Pointer>;
  button?: z.output<typeof Button>;
  selected?: z.output<typeof Selected>;
}

export function peersOf(states: ReadonlyMap<number, unknown>, selfClientId: number): BoardPeer[] {
  const peers: BoardPeer[] = [];
  for (const [clientId, state] of states) {
    if (clientId === selfClientId || typeof state !== "object" || state === null) continue;
    const raw = state as Record<string, unknown>;
    const user = User.safeParse(raw.user);
    if (!user.success) continue;
    const pointer = Pointer.safeParse(raw.pointer);
    const button = Button.safeParse(raw.button);
    const selected = Selected.safeParse(raw.selected);
    peers.push({
      clientId,
      user: user.data,
      ...(pointer.success ? { pointer: pointer.data } : {}),
      ...(button.success ? { button: button.data } : {}),
      ...(selected.success ? { selected: selected.data } : {}),
    });
  }
  return peers;
}

export function peopleOf(peers: readonly BoardPeer[]): { userId: string; name: string }[] {
  return [...new Map(peers.map((peer) => [peer.user.userId, peer.user])).values()];
}

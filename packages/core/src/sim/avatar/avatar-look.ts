import { emptyResult } from "#src/sim/space/sim-replies.ts";
import type { Look, SimResult, SimState } from "#src/sim/space/sim-types.ts";

export function setLook(
  state: Pick<SimState, "avatars">,
  userId: string,
  look: Look,
  now: number,
): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av) return r;
  av.look = look;
  r.out.push({ to: { kind: "space" }, message: { type: "avatar:look_changed", userId, look, t: now } });
  return r;
}

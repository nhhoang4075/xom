import { UNSTUCK_COOLDOWN_MS, unstuckRetryAfterMs } from "#src/rules/unstuck.ts";
import { clearInputs } from "#src/sim/avatar/avatar-inputs.ts";
import { footTx, footTy } from "#src/sim/movement.ts";
import { ack, emptyResult, reject } from "#src/sim/space/sim-replies.ts";
import type { SimResult, SimState } from "#src/sim/space/sim-types.ts";
import { pickPosition, type SpawnState } from "#src/sim/space/spawn-position.ts";
import { exitZone, type OccupancyState } from "#src/sim/zone/zone-occupancy.ts";

type UnstuckState = OccupancyState & SpawnState & Pick<SimState, "unstuckAt">;

export function unstuck(state: UnstuckState, userId: string, clientMsgId: string, now: number): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  const ref = "avatar:unstuck";
  if (!av) return reject(r, userId, ref, { code: "not_joined" }, clientMsgId);

  const retryAfterMs = unstuckRetryAfterMs(state.unstuckAt.get(userId), now);
  if (retryAfterMs > 0) return reject(r, userId, ref, { code: "rate_limited", retryAfterMs }, clientMsgId);

  if (state.map.spawns.length === 0) return reject(r, userId, ref, { code: "unavailable" }, clientMsgId);

  const position = pickPosition(
    state,
    { userId, role: av.role, zoneAccess: [...av.zoneAccess], savedPosition: null },
    {
      excludeUserId: userId,
      ...(state.map.spawns.length > 1 ? { excludeTile: { tx: footTx(av.x), ty: footTy(av.y) } } : {}),
    },
  );
  if (!position) return reject(r, userId, ref, { code: "unavailable" }, clientMsgId);

  for (const [id, at] of state.unstuckAt) if (now - at >= UNSTUCK_COOLDOWN_MS) state.unstuckAt.delete(id);
  state.unstuckAt.set(userId, now);
  clearInputs(av);
  av.moving = false;

  if (av.zoneId) exitZone(state, av, now, r);
  av.x = position.x;
  av.y = position.y;
  av.elevation = position.elevation;
  av.moving = false;
  return ack(r, userId, clientMsgId, now);
}

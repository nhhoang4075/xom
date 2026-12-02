import { advanceIntent, idleIntent, MAX_INPUT_AHEAD_TICKS, TICK_MS } from "#src/sim/movement.ts";
import { emptyResult, reject } from "#src/sim/space/sim-replies.ts";
import type { Avatar, Dir, InputStats, MoveInput, SimResult, SimState } from "#src/sim/space/sim-types.ts";

export type InputState = Pick<SimState, "avatars" | "tickNo" | "lastTickAt">;

function dirFromInput(dx: number, dy: number, fallback: Dir): Dir {
  if (dx < 0) return "left";
  if (dx > 0) return "right";
  if (dy < 0) return "up";
  if (dy > 0) return "down";
  return fallback;
}

export function bufferMove(state: InputState, userId: string, input: MoveInput, now: number): SimResult {
  const r = emptyResult();
  const av = state.avatars.get(userId);
  if (!av) return reject(r, userId, "avatar:move", { code: "not_joined" });
  if (av.graceUntil !== null) return r;
  const okAxis = (n: number) => Number.isInteger(n) && n >= -1 && n <= 1;
  if (!Number.isInteger(input.tick) || input.tick < 0 || !okAxis(input.dx) || !okAxis(input.dy))
    return reject(r, userId, "avatar:move", { code: "validation_failed" });
  if (input.tick <= state.tickNo) {
    av.lateInputs += 1;
    return r;
  }
  if (input.tick > state.tickNo + MAX_INPUT_AHEAD_TICKS) return r;
  av.inputs.set(input.tick, {
    dx: input.dx,
    dy: input.dy,
    dir: input.dir,
    slackMs: scheduledRunTime(state, input.tick, now) - now,
  });
  return r;
}

export function consumeInputStats(state: InputState, userId: string): InputStats {
  const av = state.avatars.get(userId);
  if (!av) return { tick: state.tickNo, late: 0 };
  const stats: InputStats = { tick: state.tickNo, late: av.lateInputs };
  if (av.minSlackMs !== null) stats.slackMs = av.minSlackMs;
  av.minSlackMs = null;
  return stats;
}

function scheduledRunTime(state: InputState, tick: number, now: number): number {
  return (state.lastTickAt ?? now) + (tick - state.tickNo) * TICK_MS;
}

export function clearInputs(av: Avatar): void {
  av.inputs.clear();
  av.intent = idleIntent();
  av.minSlackMs = null;
}

export function applyBufferedInput(state: Pick<SimState, "tickNo">, av: Avatar): void {
  const input = av.inputs.get(state.tickNo) ?? null;
  for (const tick of av.inputs.keys()) if (tick <= state.tickNo) av.inputs.delete(tick);
  if (av.graceUntil !== null) return;
  if (input) {
    av.dir = input.dir ?? dirFromInput(input.dx, input.dy, av.dir);
    av.minSlackMs = av.minSlackMs === null ? input.slackMs : Math.min(av.minSlackMs, input.slackMs);
  }
  av.intent = advanceIntent(av.intent, input, state.tickNo);
}

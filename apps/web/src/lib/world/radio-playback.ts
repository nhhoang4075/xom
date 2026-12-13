import { RADIO_AUDIBLE_PX } from "@xom/core/sim";

export function radioGain(distance: number, source: number, master: number, radio: number): number {
  return Math.max(0, 1 - distance / RADIO_AUDIBLE_PX) * (source / 100) * (master / 100) * (radio / 100);
}

export function radioOffset(serverNow: number, startedAt: number, duration: number): number {
  return (Math.max(0, serverNow - startedAt) / 1000) % duration;
}

export function radioPosition(
  serverNow: number,
  startedAt: number,
  durations: readonly number[],
): { index: number; time: number } | null {
  const total = durations.reduce((sum, duration) => sum + Math.max(0, duration), 0);
  if (total <= 0) return null;
  let time = radioOffset(serverNow, startedAt, total);
  for (const [index, duration] of durations.entries()) {
    if (duration <= 0) continue;
    if (time < duration) return { index, time };
    time -= duration;
  }
  return { index: durations.length - 1, time: 0 };
}

export function radioDrift(current: number, target: number, duration: number): number {
  const gap = Math.abs((current % duration) - target);
  return Math.min(gap, duration - gap);
}

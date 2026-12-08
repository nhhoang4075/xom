export const CLOSE_IN_MS = 350;
export const PULSE_PERIOD_MS = 1200;
const HALF_SIZE_PX = 7;
const PULSE_PX = 1;
const CLOSE_IN_FROM_PX = 9;

export interface MarkerFrame {
  halfSize: number;
  alpha: number;
}

export function markerFrame(ageMs: number, reducedMotion: boolean): MarkerFrame {
  if (reducedMotion) return { halfSize: HALF_SIZE_PX, alpha: 1 };
  if (ageMs < CLOSE_IN_MS) {
    const progress = Math.max(0, ageMs) / CLOSE_IN_MS;
    const left = (1 - progress) ** 3;
    return { halfSize: HALF_SIZE_PX + CLOSE_IN_FROM_PX * left, alpha: 1 - left };
  }
  const phase = ((ageMs - CLOSE_IN_MS) / PULSE_PERIOD_MS) * 2 * Math.PI;
  return { halfSize: HALF_SIZE_PX + PULSE_PX * Math.sin(phase), alpha: 1 };
}

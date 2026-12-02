export const DEFAULT_BADGE_MAX = 99;

export function formatBadgeCount(count: number, max: number = DEFAULT_BADGE_MAX): string {
  const whole = Math.max(0, Math.trunc(count));
  return whole > max ? `${max}+` : String(whole);
}

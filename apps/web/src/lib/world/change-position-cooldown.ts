import { UNSTUCK_COOLDOWN_MS } from "@xom/core/rules/unstuck";

export function changePositionCooldownStartedAt(lastSentAt: number, currentUntil: number): number {
  return Math.max(currentUntil, lastSentAt + UNSTUCK_COOLDOWN_MS);
}

export function changePositionCooldownAfterRetry(
  currentUntil: number,
  now: number,
  retryAfterMs: number,
): number {
  return Math.max(currentUntil, now + retryAfterMs);
}

export function changePositionCooldownSeconds(until: number, now: number): number {
  return Math.ceil(Math.max(0, until - now) / 1000);
}

export function changePositionButtonLabel(seconds: number): string {
  return seconds > 0 ? `Đổi vị trí (${seconds} giây)` : "Đổi vị trí";
}

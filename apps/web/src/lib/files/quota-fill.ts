export const MIN_VISIBLE_FILL = 0.01;

export function quotaFill(usedBytes: number, maxBytes: number): number {
  if (usedBytes <= 0) return 0;
  return Math.min(1, Math.max(MIN_VISIBLE_FILL, usedBytes / maxBytes));
}

export function fullJitterDelay(
  attempt: number,
  opts: { baseMs: number; capMs: number; random?: () => number },
): number {
  const { baseMs, capMs, random = Math.random } = opts;
  const exp = Math.min(capMs, baseMs * 2 ** Math.max(0, attempt));
  return Math.round(exp * random());
}

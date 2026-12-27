import { DAY_MS } from "./time.ts";

export const HANDLE_CHANGE_INTERVAL_MS = 30 * DAY_MS;

export function handleChangeRetryAt(lastChangedAt: number | null, now: number): number | null {
  if (lastChangedAt === null) return null;
  const retryAt = lastChangedAt + HANDLE_CHANGE_INTERVAL_MS;
  return now < retryAt ? retryAt : null;
}

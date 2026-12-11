import { dayIndex, dayStart } from "@xom/core/rules";
import { matchTimeZone } from "@xom/protocol";
import { AppError } from "#src/shared/errors.ts";

type TimeZoneChange = {
  from: string;
  to: string;
  requestedAt: number;
  effectiveAt: number;
};

function timeZoneChanges(stored: Record<string, unknown>): TimeZoneChange[] {
  return Array.isArray(stored.timeZoneChanges) ? (stored.timeZoneChanges as TimeZoneChange[]) : [];
}

export function effectiveRewardTimeZone(
  stored: Record<string, unknown>,
  chosen: string,
  atMs: number,
): string {
  const changes = timeZoneChanges(stored);
  return changes.findLast((change) => change.effectiveAt <= atMs)?.to ?? changes[0]?.from ?? chosen;
}

export function scheduleRewardTimeZone(
  stored: Record<string, unknown>,
  currentChoice: string,
  nextChoice: string,
  atMs: number,
): Record<string, unknown> {
  const to = matchTimeZone(nextChoice);
  if (!to || to === currentChoice) return {};
  const changes = timeZoneChanges(stored);
  const from = effectiveRewardTimeZone(stored, currentChoice, atMs);
  const today = dayIndex(atMs, from);
  const last = changes.at(-1);
  if (last && dayIndex(last.requestedAt, from) === today) {
    throw new AppError("quota_exceeded", "User time zone can change only once per day");
  }
  return {
    timeZoneChanges: [...changes, { from, to, requestedAt: atMs, effectiveAt: dayStart(today + 1, from) }],
  };
}

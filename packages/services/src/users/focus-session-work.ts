import { focusMinutesByDay } from "@xom/core/rules";
import type { schema } from "@xom/db";

type FocusSessionRow = typeof schema.focusSessions.$inferSelect;

export function focusSessionWork(row: FocusSessionRow, timeZoneAt: (at: number) => string) {
  const from = row.startedAt.getTime();
  return focusMinutesByDay({
    segments: row.rhythmSegments ?? [{ rhythm: row.rhythm, anchorAt: from, startedAt: from }],
    from,
    to: row.endedAt?.getTime() ?? from,
    timeZoneAt,
  });
}

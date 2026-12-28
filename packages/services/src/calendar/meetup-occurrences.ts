import {
  applyExceptions,
  type EffectiveOccurrence,
  endRepeatAt,
  expandOccurrences,
  type MeetupException,
  type MeetupOccurrence,
  overlaps,
} from "@xom/core/rules";
import { type DbOrTx, schema } from "@xom/db";
import { and, eq, gte, isNull, lte, type SQL, sql } from "drizzle-orm";

const { meetups } = schema;
type SeriesRow = Pick<
  typeof meetups.$inferSelect,
  | "title"
  | "description"
  | "kind"
  | "zoneId"
  | "reserveZone"
  | "createNotes"
  | "startsAt"
  | "endsAt"
  | "rrule"
  | "timezone"
  | "exceptions"
>;

export function rootOccurrences(
  row: Pick<SeriesRow, "startsAt" | "endsAt" | "rrule" | "timezone">,
): MeetupOccurrence[] {
  return expandOccurrences({
    startsAt: row.startsAt.getTime(),
    endsAt: row.endsAt.getTime(),
    rrule: row.rrule,
    timeZone: row.timezone,
  });
}

export function meetupOccurrences(row: SeriesRow): EffectiveOccurrence[] {
  return applyExceptions(rootOccurrences(row), row, row.exceptions);
}

export function keepStartedOccurrences<T extends SeriesRow>(previous: SeriesRow, next: T, now: number): T {
  if (previous.rrule === null && next.rrule === null) return next;
  const before = meetupOccurrences(
    previous.rrule === null ? { ...previous, timezone: next.timezone } : previous,
  );
  const started = before.filter((occurrence) => occurrence.startsAt <= now);
  if (started.length === 0) return next;

  const startedDates = new Set(started.map((occurrence) => occurrence.occurrence));
  const pendingDates = new Set(
    before.map((occurrence) => occurrence.occurrence).filter((date) => !startedDates.has(date)),
  );
  let { rrule } = next;
  if (rrule === null && previous.rrule !== null) {
    const endless = endRepeatAt(previous.rrule, Date.UTC(9999, 0));
    const remaining = rootOccurrences({ ...next, rrule: endless }).find(
      (root) => pendingDates.has(root.occurrence) && root.startsAt > now,
    );
    const last = Math.max(...started.map((occurrence) => occurrence.startsAt));
    rrule = endRepeatAt(previous.rrule, remaining?.startsAt ?? last);
  }

  const kept: MeetupException[] = started.map(({ cancelledAt, ...occurrence }) => ({
    ...occurrence,
    ...(cancelledAt === null ? {} : { cancelledAt }),
    kept: true,
  }));
  const roots = rootOccurrences({ ...next, rrule });
  const dates = new Set(roots.map((root) => root.occurrence));
  const pending = previous.exceptions.filter(
    (exception) =>
      !startedDates.has(exception.occurrence) && dates.has(exception.occurrence) && !exception.skipped,
  );
  const skipped: MeetupException[] = roots
    .filter(
      (root) =>
        root.startsAt <= now && !startedDates.has(root.occurrence) && !pendingDates.has(root.occurrence),
    )
    .map(({ occurrence }) => ({ occurrence, skipped: true }));
  return { ...next, rrule, exceptions: [...kept, ...pending, ...skipped] };
}

export function seriesBounds(row: SeriesRow): { seriesStartsAt: Date | null; seriesEndsAt: Date | null } {
  if (row.rrule === null) return { seriesStartsAt: null, seriesEndsAt: null };
  const occurrences = meetupOccurrences(row);
  return {
    seriesStartsAt: new Date(Math.min(row.startsAt.getTime(), ...occurrences.map((o) => o.startsAt))),
    seriesEndsAt: new Date(Math.max(row.endsAt.getTime(), ...occurrences.map((o) => o.endsAt))),
  };
}

export function seriesEndsFrom(from: Date): SQL {
  return gte(sql`coalesce(${meetups.seriesEndsAt}, ${meetups.endsAt})`, from.toISOString());
}

export function seriesTouches(from: Date, to: Date): SQL | undefined {
  return and(
    lte(sql`coalesce(${meetups.seriesStartsAt}, ${meetups.startsAt})`, to.toISOString()),
    seriesEndsFrom(from),
  );
}

export async function listOccupiedZoneIds(
  db: DbOrTx,
  spaceId: string,
  from: Date,
  to: Date,
  options: { reservedOnly: boolean },
): Promise<Set<string>> {
  const rows = await db
    .select()
    .from(meetups)
    .where(and(eq(meetups.spaceId, spaceId), isNull(meetups.cancelledAt), seriesTouches(from, to)));
  const range = { startsAt: from.getTime(), endsAt: to.getTime() };
  const ids = new Set<string>();
  for (const occurrence of rows.flatMap(meetupOccurrences)) {
    if (occurrence.zoneId === null || occurrence.cancelledAt !== null) continue;
    if (options.reservedOnly && !occurrence.reserveZone) continue;
    if (overlaps(occurrence, range)) ids.add(occurrence.zoneId);
  }
  return ids;
}

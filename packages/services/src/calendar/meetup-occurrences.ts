import {
  applyExceptions,
  type EffectiveOccurrence,
  expandOccurrences,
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

export function seriesBounds(row: SeriesRow): { seriesStartsAt: Date | null; seriesEndsAt: Date | null } {
  if (row.rrule === null) return { seriesStartsAt: null, seriesEndsAt: null };
  const occurrences = meetupOccurrences(row);
  return {
    seriesStartsAt: new Date(Math.min(row.startsAt.getTime(), ...occurrences.map((o) => o.startsAt))),
    seriesEndsAt: new Date(Math.max(row.endsAt.getTime(), ...occurrences.map((o) => o.endsAt))),
  };
}

export function seriesTouches(from: Date, to: Date): SQL | undefined {
  return and(
    lte(sql`coalesce(${meetups.seriesStartsAt}, ${meetups.startsAt})`, to.toISOString()),
    gte(sql`coalesce(${meetups.seriesEndsAt}, ${meetups.endsAt})`, from.toISOString()),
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

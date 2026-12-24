import { expandOccurrences, type MeetupOccurrence, overlaps } from "@xom/core/rules";
import { type DbOrTx, schema } from "@xom/db";
import { and, eq, gte, isNotNull, isNull, lte, type SQL, sql } from "drizzle-orm";

const { meetups } = schema;
type SeriesRow = Pick<typeof meetups.$inferSelect, "startsAt" | "endsAt" | "rrule" | "timezone">;

export function meetupOccurrences(row: SeriesRow): MeetupOccurrence[] {
  return expandOccurrences({
    startsAt: row.startsAt.getTime(),
    endsAt: row.endsAt.getTime(),
    rrule: row.rrule,
    timeZone: row.timezone,
  });
}

export function seriesTouches(from: Date, to: Date): SQL | undefined {
  return and(
    lte(meetups.startsAt, to),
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
    .select({
      zoneId: meetups.zoneId,
      startsAt: meetups.startsAt,
      endsAt: meetups.endsAt,
      rrule: meetups.rrule,
      timezone: meetups.timezone,
    })
    .from(meetups)
    .where(
      and(
        eq(meetups.spaceId, spaceId),
        isNotNull(meetups.zoneId),
        isNull(meetups.cancelledAt),
        options.reservedOnly ? eq(meetups.reserveZone, true) : undefined,
        seriesTouches(from, to),
      ),
    );
  const range = { startsAt: from.getTime(), endsAt: to.getTime() };
  const ids = new Set<string>();
  for (const row of rows) {
    if (row.zoneId !== null && meetupOccurrences(row).some((o) => overlaps(o, range))) ids.add(row.zoneId);
  }
  return ids;
}

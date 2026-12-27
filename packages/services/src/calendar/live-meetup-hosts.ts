import type { LiveMeetupMuteContext } from "@xom/core/rules";
import { schema } from "@xom/db";
import { and, eq, isNull } from "drizzle-orm";
import { meetupOccurrences, seriesTouches } from "#src/calendar/meetup-occurrences.ts";
import type { Deps } from "#src/shared/deps.ts";

const { meetups } = schema;

export async function loadLiveMeetupsHostedBy(
  { db }: Pick<Deps, "db">,
  v: { spaceId: string; hostUserId: string; at: Date },
): Promise<LiveMeetupMuteContext[]> {
  const rows = await db
    .select()
    .from(meetups)
    .where(
      and(
        eq(meetups.spaceId, v.spaceId),
        eq(meetups.hostId, v.hostUserId),
        isNull(meetups.cancelledAt),
        seriesTouches(v.at, v.at),
      ),
    );

  return rows.flatMap((row) =>
    meetupOccurrences(row).flatMap((occurrence) => {
      const at = v.at.getTime();
      if (
        occurrence.zoneId === null ||
        occurrence.cancelledAt !== null ||
        occurrence.startsAt > at ||
        at >= occurrence.endsAt
      )
        return [];
      return [
        {
          hostUserId: row.hostId,
          zoneId: occurrence.zoneId,
          startsAt: occurrence.startsAt,
          endsAt: occurrence.endsAt,
        },
      ];
    }),
  );
}

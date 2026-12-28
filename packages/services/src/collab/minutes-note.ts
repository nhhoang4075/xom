import { parseMeetupOccurrenceId } from "@xom/core/rules";
import { schema } from "@xom/db";
import { and, between, eq, isNull } from "drizzle-orm";
import { minutesNoteIds } from "#src/calendar/meetup-minutes.ts";
import { occurrenceViews } from "#src/calendar/meetups.ts";
import type { Deps } from "#src/shared/deps.ts";

const { meetups, spaces } = schema;

export async function findMinutesNote(
  deps: Pick<Deps, "db" | "clock">,
  spaceId: string,
  collabDocId: string,
): Promise<{ meetupId: string; zoneId: string | null } | null> {
  const ref = parseMeetupOccurrenceId(collabDocId);
  if (!ref) return null;
  const rows = await deps.db
    .select({ meetup: meetups })
    .from(meetups)
    .innerJoin(spaces, eq(spaces.id, meetups.spaceId))
    .where(
      and(
        eq(meetups.spaceId, spaceId),
        between(meetups.id, ref.firstMeetupId, ref.lastMeetupId),
        isNull(spaces.deletedAt),
      ),
    );
  const named = rows
    .flatMap(({ meetup }) => occurrenceViews(meetup))
    .filter((view) => view.occurrence === ref.occurrence);
  const [occurrence] = named;
  if (!occurrence || !(await minutesNoteIds(deps, named)).has(collabDocId)) return null;
  return { meetupId: occurrence.id, zoneId: occurrence.zoneId };
}

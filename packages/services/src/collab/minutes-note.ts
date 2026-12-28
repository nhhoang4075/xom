import { minutesNoteIds } from "#src/calendar/meetup-minutes.ts";
import { meetupsWithOccurrenceId } from "#src/calendar/meetup-occurrence-lookup.ts";
import { occurrenceViews } from "#src/calendar/meetups.ts";
import type { Deps } from "#src/shared/deps.ts";

export async function findMinutesNote(
  deps: Pick<Deps, "db" | "clock">,
  spaceId: string,
  collabDocId: string,
): Promise<{ meetupId: string; zoneId: string | null } | null> {
  const { occurrence: date, rows } = await meetupsWithOccurrenceId(deps, collabDocId);
  const named = rows
    .filter((meetup) => meetup.spaceId === spaceId)
    .flatMap((meetup) => occurrenceViews(meetup))
    .filter((view) => view.occurrence === date);
  const [occurrence] = named;
  if (!occurrence || !(await minutesNoteIds(deps, named)).has(collabDocId)) return null;
  return { meetupId: occurrence.id, zoneId: occurrence.zoneId };
}

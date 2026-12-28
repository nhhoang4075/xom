import { parseMeetupOccurrenceId } from "@xom/core/rules";
import { schema } from "@xom/db";
import { and, between, eq, isNull } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { meetups, spaces } = schema;

export async function meetupsWithOccurrenceId(
  deps: Pick<Deps, "db">,
  occurrenceId: string,
): Promise<{ occurrence: string; rows: (typeof meetups.$inferSelect)[] }> {
  const ref = parseMeetupOccurrenceId(occurrenceId);
  if (!ref) return { occurrence: "", rows: [] };
  const found = await deps.db
    .select({ meetup: meetups })
    .from(meetups)
    .innerJoin(spaces, eq(spaces.id, meetups.spaceId))
    .where(and(between(meetups.id, ref.firstMeetupId, ref.lastMeetupId), isNull(spaces.deletedAt)));
  return { occurrence: ref.occurrence, rows: found.map(({ meetup }) => meetup) };
}

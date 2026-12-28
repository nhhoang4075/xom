import { hasMinutes, meetupOccurrenceId, noteDocName } from "@xom/core/rules";
import { schema } from "@xom/db";
import { inArray } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { collabDocs } = schema;

interface MinutesOccurrence {
  id: string;
  spaceId: string;
  occurrence: string;
  startsAt: Date;
  cancelledAt: Date | null;
  createNotes: boolean;
}

export async function minutesNoteIds(
  deps: Pick<Deps, "db" | "clock">,
  occurrences: readonly MinutesOccurrence[],
): Promise<Set<string>> {
  const now = deps.clock.now().getTime();
  const started = occurrences
    .filter((occurrence) => occurrence.startsAt.getTime() <= now)
    .map((occurrence) => {
      const noteId = meetupOccurrenceId(occurrence.id, occurrence.occurrence);
      return { occurrence, noteId, name: noteDocName(occurrence.spaceId, noteId) };
    });
  if (started.length === 0) return new Set();
  const rows = await deps.db
    .select({ name: collabDocs.name })
    .from(collabDocs)
    .where(
      inArray(
        collabDocs.name,
        started.map(({ name }) => name),
      ),
    );
  const saved = new Set(rows.map((row) => row.name));
  return new Set(
    started
      .filter(({ occurrence, name }) =>
        hasMinutes(
          {
            startsAt: occurrence.startsAt.getTime(),
            cancelledAt: occurrence.cancelledAt?.getTime() ?? null,
            createNotes: occurrence.createNotes,
          },
          saved.has(name),
          now,
        ),
      )
      .map(({ noteId }) => noteId),
  );
}

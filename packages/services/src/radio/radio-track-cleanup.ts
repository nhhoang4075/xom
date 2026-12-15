import { schema } from "@xom/db";
import { and, asc, eq, isNull, lt, or } from "drizzle-orm";
import { radioStagingKey } from "#src/radio/radio-tracks.ts";
import type { Deps } from "#src/shared/deps.ts";

const { radioTracks } = schema;
const BATCH = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

export async function purgeExpiredRadioTracks(deps: Pick<Deps, "db" | "clock" | "objectStore">) {
  const now = deps.clock.now().getTime();
  const expired = or(
    lt(radioTracks.deletedAt, new Date(now - 30 * DAY_MS)),
    and(
      isNull(radioTracks.durationMs),
      isNull(radioTracks.deletedAt),
      lt(radioTracks.createdAt, new Date(now - DAY_MS)),
    ),
  );
  let purged = 0;
  for (;;) {
    const result = await deps.db.transaction(async (tx) => {
      const rows = await tx
        .select({ id: radioTracks.id, objectKey: radioTracks.objectKey })
        .from(radioTracks)
        .where(expired)
        .orderBy(asc(radioTracks.createdAt))
        .limit(BATCH)
        .for("update", { skipLocked: true });
      for (const row of rows) {
        if (row.objectKey !== null) {
          await deps.objectStore.delete(row.objectKey);
          await deps.objectStore.delete(radioStagingKey(row.objectKey));
        }
        await tx.delete(radioTracks).where(eq(radioTracks.id, row.id));
      }
      return rows.length;
    });
    purged += result;
    if (result < BATCH) return { purged };
  }
}

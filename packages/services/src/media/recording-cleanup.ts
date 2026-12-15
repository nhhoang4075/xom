import { RECORDING_RETENTION_MS } from "@xom/core/rules";
import { recordings } from "@xom/db/schema";
import { and, asc, eq, inArray, isNotNull, isNull, lt, lte, or } from "drizzle-orm";
import { isRecordingKey } from "#src/media/recording-key.ts";
import type { Deps } from "#src/shared/deps.ts";

export async function purgeExpiredRecordings(deps: Pick<Deps, "db" | "clock" | "objectStore">) {
  const cutoff = new Date(deps.clock.now().getTime() - RECORDING_RETENTION_MS);
  const expired = or(
    isNotNull(recordings.deletedAt),
    lte(recordings.endedAt, cutoff),
    and(
      inArray(recordings.status, ["cancelled", "failed"]),
      isNull(recordings.startedAt),
      isNull(recordings.endedAt),
      lt(recordings.createdAt, cutoff),
    ),
  );
  let purged = 0;
  for (;;) {
    const count = await deps.db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: recordings.id, spaceId: recordings.spaceId, objectKey: recordings.objectKey })
        .from(recordings)
        .where(expired)
        .orderBy(asc(recordings.id))
        .limit(1)
        .for("update", { skipLocked: true });
      if (!row) return 0;
      if (!isRecordingKey(row.spaceId, row.objectKey)) throw new Error("Invalid recording object key.");
      await deps.objectStore.delete(row.objectKey);
      const deleted = await tx
        .delete(recordings)
        .where(and(eq(recordings.id, row.id), expired))
        .returning({ id: recordings.id });
      return deleted.length;
    });
    if (!count) return { purged };
    purged += count;
  }
}

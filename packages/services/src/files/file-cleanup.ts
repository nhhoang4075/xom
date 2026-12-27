import { FILES } from "@xom/core/rules";
import { files } from "@xom/db/schema";
import { and, asc, inArray, isNull, lt, type SQL } from "drizzle-orm";
import { fileUploadKey } from "#src/files/file-access.ts";
import { documentTextCacheKey } from "#src/files/librarian.ts";
import type { Deps } from "#src/shared/deps.ts";

export const FILE_CLEANUP_BATCH = 100;

export type FileCleanupResult = { trashed: number; abandoned: number };
type CleanupDeps = Pick<Deps, "db" | "clock" | "objectStore">;

async function purgeBatch(deps: CleanupDeps, expired: SQL): Promise<number> {
  return deps.db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: files.id, spaceId: files.spaceId, objectKey: files.objectKey })
      .from(files)
      .where(expired)
      .orderBy(asc(files.createdAt))
      .limit(FILE_CLEANUP_BATCH)
      .for("update", { skipLocked: true });
    if (rows.length === 0) return 0;
    for (const row of rows) {
      await deps.objectStore.delete(documentTextCacheKey(row.spaceId, row.id));
      await deps.objectStore.delete(row.objectKey);
      await deps.objectStore.delete(fileUploadKey(row.objectKey));
    }
    const deleted = await tx
      .delete(files)
      .where(
        and(
          inArray(
            files.id,
            rows.map((row) => row.id),
          ),
          expired,
        ),
      )
      .returning({ id: files.id });
    return deleted.length;
  });
}

async function purgeAll(deps: CleanupDeps, expired: SQL): Promise<number> {
  let total = 0;
  for (;;) {
    const deleted = await purgeBatch(deps, expired);
    total += deleted;
    if (deleted < FILE_CLEANUP_BATCH) return total;
  }
}

export async function purgeExpiredFiles(deps: CleanupDeps): Promise<FileCleanupResult> {
  const nowMs = deps.clock.now().getTime();
  const trashedBefore = new Date(nowMs - FILES.softDeleteRetentionMs);
  const startedBefore = new Date(nowMs - FILES.abandonedUploadMs);
  const trashed = await purgeAll(deps, lt(files.deletedAt, trashedBefore) as SQL);
  const abandoned = await purgeAll(
    deps,
    and(isNull(files.completedAt), lt(files.createdAt, startedBefore)) as SQL,
  );
  return { trashed, abandoned };
}

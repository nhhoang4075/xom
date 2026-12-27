import type { Role } from "@xom/core/rules";
import { maxSpaceBytes } from "@xom/core/rules/files";
import { type DbOrTx, schema } from "@xom/db";
import { and, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import { readSpaceLevel } from "#src/economy/space-level.ts";
import type { FileRow } from "#src/files/file-dto.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, notFound } from "#src/shared/errors.ts";
import { getRole } from "#src/spaces/spaces.ts";

const { files } = schema;

export const fileUploadKey = (objectKey: string): string => `${objectKey}-upload`;

export const FILE_NOT_FOUND = "Không tìm thấy file.";

export function rejectShelf(zoneId: string | null | undefined): void {
  if (zoneId !== null && zoneId !== undefined)
    throw new AppError("validation_failed", "Kệ tài liệu của phòng chưa mở.");
}

export async function findFile(deps: { db: DbOrTx }, fileId: string): Promise<FileRow | null> {
  const [row] = await deps.db.select().from(files).where(eq(files.id, fileId)).limit(1);
  return row ?? null;
}

export async function fileWithRole(
  deps: Pick<Deps, "db">,
  actorId: string,
  fileId: string,
): Promise<{ file: FileRow; role: Role }> {
  const file = await findFile(deps, fileId);
  if (!file) throw notFound(FILE_NOT_FOUND);
  const role = await getRole(deps, file.spaceId, actorId);
  if (!role) throw notFound(FILE_NOT_FOUND);
  return { file, role };
}

export async function usedSpaceBytes(deps: { db: DbOrTx }, spaceId: string, exceptFileId?: string) {
  const [row] = await deps.db
    .select({ used: sql<string>`coalesce(sum(${files.sizeBytes}), 0)` })
    .from(files)
    .where(
      and(
        eq(files.spaceId, spaceId),
        or(isNotNull(files.completedAt), isNull(files.deletedAt)),
        exceptFileId ? ne(files.id, exceptFileId) : undefined,
      ),
    );
  return Number(row?.used ?? 0);
}

export async function spaceMaxBytes(deps: { db: DbOrTx }, spaceId: string): Promise<number> {
  return maxSpaceBytes(await readSpaceLevel(deps, spaceId));
}

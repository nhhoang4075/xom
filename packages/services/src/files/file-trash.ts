import { can } from "@xom/core/rules";
import { isRestorable } from "@xom/core/rules/files";
import { type DbOrTx, schema } from "@xom/db";
import type { FileDto } from "@xom/protocol";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { FILE_NOT_FOUND, fileWithRole } from "#src/files/file-access.ts";
import { toFileDto } from "#src/files/file-dto.ts";
import { documentTextCacheKey } from "#src/files/librarian.ts";
import type { Deps } from "#src/shared/deps.ts";
import { conflict, forbidden, notFound } from "#src/shared/errors.ts";

const { files } = schema;

export async function deleteFile(
  deps: { db: DbOrTx } & Pick<Deps, "clock" | "ids" | "eventBus" | "objectStore">,
  actorId: string,
  fileId: string,
): Promise<void> {
  const { file, role } = await fileWithRole(deps, actorId, fileId);
  if (!file.completedAt || file.deletedAt || file.zoneId !== null) throw notFound(FILE_NOT_FOUND);
  if (!can(role, "file.delete", { isAuthor: file.uploadedBy === actorId }))
    throw forbidden("Bạn chỉ xoá được file do mình tải lên.");
  await deps.objectStore.delete(documentTextCacheKey(file.spaceId, file.id));
  const now = deps.clock.now();
  const [row] = await deps.db
    .update(files)
    .set({ deletedAt: now, deletedBy: actorId, updatedAt: now })
    .where(and(eq(files.id, file.id), isNull(files.deletedAt)))
    .returning({ id: files.id });
  if (!row) throw notFound(FILE_NOT_FOUND);
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "file.removed",
    v: 1,
    t: now.getTime(),
    spaceId: file.spaceId,
    data: { fileId: file.id, zoneId: file.zoneId, byUserId: actorId },
  });
}

export async function restoreFile(
  deps: Pick<Deps, "db" | "clock">,
  actorId: string,
  fileId: string,
): Promise<FileDto> {
  const { file, role } = await fileWithRole(deps, actorId, fileId);
  if (!file.completedAt || file.zoneId !== null || !file.uploadedBy) throw notFound(FILE_NOT_FOUND);
  if (!can(role, "file.restore")) throw forbidden("Chỉ chủ xóm và quản trị viên khôi phục được file.");
  if (!file.deletedAt) throw conflict("File này chưa bị xoá.");
  const now = deps.clock.now();
  if (!isRestorable(file.deletedAt.getTime(), now.getTime())) throw notFound(FILE_NOT_FOUND);
  const [row] = await deps.db
    .update(files)
    .set({ deletedAt: null, deletedBy: null, updatedAt: now })
    .where(and(eq(files.id, file.id), isNotNull(files.deletedAt)))
    .returning();
  if (!row) throw conflict("File này chưa bị xoá.");
  return toFileDto(deps, row);
}

export async function purgeFile(
  deps: Pick<Deps, "db" | "objectStore">,
  actorId: string,
  fileId: string,
): Promise<void> {
  const { file, role } = await fileWithRole(deps, actorId, fileId);
  if (!file.completedAt || file.zoneId !== null || !file.uploadedBy) throw notFound(FILE_NOT_FOUND);
  if (!can(role, "file.purge")) throw forbidden("Chỉ chủ xóm và quản trị viên xoá vĩnh viễn được file.");
  if (!file.deletedAt) throw conflict("File này chưa nằm trong thùng rác.");
  await deps.objectStore.delete(documentTextCacheKey(file.spaceId, file.id));
  await deps.objectStore.delete(file.objectKey);
  await deps.db.delete(files).where(and(eq(files.id, file.id), isNotNull(files.deletedAt)));
}

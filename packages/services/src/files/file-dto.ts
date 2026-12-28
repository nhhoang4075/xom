import type { FileContentType } from "@xom/core/rules/files";
import { type DbOrTx, schema } from "@xom/db";
import type { FileDto } from "@xom/protocol";
import { count, inArray } from "drizzle-orm";
import { notFound } from "#src/shared/errors.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { files, fileOpens, thanks, users } = schema;

export type FileRow = typeof files.$inferSelect;

export async function toFileDtos(deps: { db: DbOrTx }, rows: FileRow[]): Promise<FileDto[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const uploaderIds = [...new Set(rows.flatMap((r) => (r.uploadedBy ? [r.uploadedBy] : [])))];
  const [opens, thanked, uploaders] = await Promise.all([
    deps.db
      .select({ fileId: fileOpens.fileId, n: count() })
      .from(fileOpens)
      .where(inArray(fileOpens.fileId, ids))
      .groupBy(fileOpens.fileId),
    deps.db
      .select({ fileId: thanks.fileId, n: count() })
      .from(thanks)
      .where(inArray(thanks.fileId, ids))
      .groupBy(thanks.fileId),
    uploaderIds.length ? deps.db.select().from(users).where(inArray(users.id, uploaderIds)) : [],
  ]);
  const openCount = new Map(opens.map((o) => [o.fileId, o.n]));
  const thanksCount = new Map(thanked.map((t) => [t.fileId, t.n]));
  const uploaderOf = new Map(uploaders.map((u) => [u.id, toUserSummary(u)]));
  return rows.map((row) => {
    const uploader = row.uploadedBy ? uploaderOf.get(row.uploadedBy) : undefined;
    if (!uploader) throw notFound("Không tìm thấy người tải file lên.");
    return {
      fileId: row.id,
      spaceId: row.spaceId,
      zoneId: row.zoneId,
      folder: row.folder,
      name: row.name,
      contentType: row.mime as FileContentType,
      sizeBytes: row.sizeBytes,
      source: row.source,
      uploader,
      pinned: row.pinned,
      openCount: openCount.get(row.id) ?? 0,
      thanksCount: thanksCount.get(row.id) ?? 0,
      hiddenAt: row.hiddenAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
    };
  });
}

export async function toFileDto(deps: { db: DbOrTx }, row: FileRow): Promise<FileDto> {
  const [dto] = await toFileDtos(deps, [row]);
  if (!dto) throw notFound("Không tìm thấy file.");
  return dto;
}

import type { DocumentExtractor } from "@xom/core/ports/document-extractor";
import { can, FILES, type Role } from "@xom/core/rules";
import {
  fileContentDisposition,
  hasTextPreview,
  isFileContentType,
  isRestorable,
} from "@xom/core/rules/files";
import { schema } from "@xom/db";
import {
  CHAT_IMAGE_CONTENT_TYPES,
  type DownloadUrl,
  type FILE_SOURCES,
  type FileDto,
  type FilePreview,
  type FileQuota,
} from "@xom/protocol";
import { and, desc, eq, gt, isNotNull, isNull, type SQL, sql } from "drizzle-orm";
import {
  FILE_NOT_FOUND,
  fileWithRole,
  rejectShelf,
  spaceMaxBytes,
  usedSpaceBytes,
} from "#src/files/file-access.ts";
import { type FileRow, toFileDto, toFileDtos } from "#src/files/file-dto.ts";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { conflict, forbidden, notFound } from "#src/shared/errors.ts";
import { requireMember } from "#src/spaces/spaces.ts";

const { files, fileOpens } = schema;

const GET_TTL_SECONDS = FILES.presignedGetTtlMs / 1000;
const TEXT_PREVIEW_READ_BYTES = 400 * 1024;

export interface ListSpaceFilesQuery {
  zoneId?: string | undefined;
  source?: (typeof FILE_SOURCES)[number] | undefined;
  pinned?: boolean | undefined;
  q?: string | undefined;
  deleted?: boolean | undefined;
  cursor?: string | undefined;
  limit: number;
}

function namePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

export async function listSpaceFiles(
  deps: Pick<Deps, "db" | "clock"> & { config: Pick<Deps["config"], "cursorSecret"> },
  actorId: string,
  spaceId: string,
  query: ListSpaceFilesQuery,
): Promise<{ items: FileDto[]; nextCursor: string | null }> {
  const { role } = await requireMember(deps, spaceId, actorId);
  rejectShelf(query.zoneId);
  if (!can(role, "file.view")) throw forbidden("Bạn không xem được tủ tài liệu.");
  const trash = query.deleted === true;
  if (trash && !can(role, "file.restore"))
    throw forbidden("Chỉ chủ xóm và quản trị viên xem được thùng rác.");

  const kind = trash ? "files_trash" : "files";
  const sortColumn = trash ? files.deletedAt : files.createdAt;
  const after = query.cursor ? await decodeCursor(deps.config.cursorSecret, kind, query.cursor) : null;
  const retentionStart = new Date(deps.clock.now().getTime() - FILES.softDeleteRetentionMs);
  const filters: (SQL | undefined)[] = [
    eq(files.spaceId, spaceId),
    isNull(files.zoneId),
    isNotNull(files.completedAt),
    isNotNull(files.uploadedBy),
    trash ? gt(files.deletedAt, retentionStart) : isNull(files.deletedAt),
    can(role, "file.hide") ? undefined : isNull(files.hiddenAt),
    query.source ? eq(files.source, query.source) : undefined,
    query.pinned === undefined ? undefined : eq(files.pinned, query.pinned),
    query.q ? sql`${files.name} ilike ${namePattern(query.q)} escape '\\'` : undefined,
    after
      ? sql`(${sortColumn}, ${files.id}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
      : undefined,
  ];

  const rows = await deps.db
    .select({ row: files, sortRaw: sql<string>`${sortColumn}::text` })
    .from(files)
    .where(and(...filters))
    .orderBy(desc(sortColumn), desc(files.id))
    .limit(query.limit + 1);

  const pageRows = rows.slice(0, query.limit);
  const items = await toFileDtos(
    deps,
    pageRows.map((r) => r.row),
  );
  const last = pageRows.at(-1);
  const nextCursor =
    rows.length > query.limit && last
      ? await encodeCursor(deps.config.cursorSecret, kind, { sortKey: last.sortRaw, id: last.row.id })
      : null;
  return { items, nextCursor };
}

export async function getFileQuota(
  deps: Pick<Deps, "db">,
  actorId: string,
  spaceId: string,
  query: { zoneId?: string | undefined },
): Promise<FileQuota> {
  const { role } = await requireMember(deps, spaceId, actorId);
  rejectShelf(query.zoneId);
  if (!can(role, "file.upload")) throw forbidden("Chỉ thành viên xem được dung lượng tủ tài liệu.");
  const [usedBytes, maxBytes] = await Promise.all([
    usedSpaceBytes(deps, spaceId),
    spaceMaxBytes(deps, spaceId),
  ]);
  return {
    usedBytes,
    maxBytes,
    shelfFileCount: null,
    shelfCapacity: null,
  };
}

export async function viewableFile(deps: Pick<Deps, "db">, actorId: string, fileId: string) {
  const { file, role } = await fileWithRole(deps, actorId, fileId);
  if (!file.completedAt || file.deletedAt || file.zoneId !== null || !file.uploadedBy)
    throw notFound(FILE_NOT_FOUND);
  if (file.hiddenAt && !can(role, "file.hide")) throw notFound(FILE_NOT_FOUND);
  if (!can(role, "file.view")) throw forbidden("Bạn không xem được file này.");
  return file;
}

export async function getFile(deps: Pick<Deps, "db">, actorId: string, fileId: string): Promise<FileDto> {
  return toFileDto(deps, await viewableFile(deps, actorId, fileId));
}

function trashedFileForStaff(file: FileRow, role: Role, now: Date): FileRow {
  if (!file.completedAt || file.zoneId !== null || !file.uploadedBy || !file.deletedAt)
    throw notFound(FILE_NOT_FOUND);
  if (!can(role, "file.restore") || !isRestorable(file.deletedAt.getTime(), now.getTime()))
    throw notFound(FILE_NOT_FOUND);
  return file;
}

export async function getChatImage(
  deps: Pick<Deps, "db" | "clock" | "objectStore">,
  actorId: string,
  fileId: string,
): Promise<DownloadUrl> {
  const { file: found, role } = await fileWithRole(deps, actorId, fileId);
  const file = found.deletedAt
    ? trashedFileForStaff(found, role, deps.clock.now())
    : await viewableFile(deps, actorId, fileId);
  if (file.source !== "chat" || !(CHAT_IMAGE_CONTENT_TYPES as readonly string[]).includes(file.mime))
    throw notFound(FILE_NOT_FOUND);
  const signed = await deps.objectStore.presignGet(file.objectKey, {
    contentType: file.mime,
    contentDisposition: "inline",
    ttlSeconds: GET_TTL_SECONDS,
  });
  return { url: signed.url, expiresAt: signed.expiresAt.toISOString() };
}

async function recordOpen(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  file: FileRow,
  actorId: string,
): Promise<void> {
  const uploaderId = file.uploadedBy;
  if (uploaderId && uploaderId !== actorId) {
    const now = deps.clock.now();
    const opened = await deps.db
      .insert(fileOpens)
      .values({ fileId: file.id, userId: actorId, firstOpenedAt: now })
      .onConflictDoNothing()
      .returning({ fileId: fileOpens.fileId });
    if (opened.length)
      await deps.eventBus.publish({
        busEventId: deps.ids.uuid(),
        type: "file.opened",
        v: 1,
        t: now.getTime(),
        spaceId: file.spaceId,
        data: { fileId: file.id, userId: actorId, uploaderId },
      });
  }
}

export async function getFilePreview(
  deps: Pick<Deps, "db" | "clock" | "ids" | "objectStore" | "eventBus"> & { documents: DocumentExtractor },
  actorId: string,
  fileId: string,
): Promise<FilePreview> {
  const file = await viewableFile(deps, actorId, fileId);
  if (!hasTextPreview(file.mime)) throw notFound(FILE_NOT_FOUND);
  const plain = file.mime.startsWith("text/");
  const readBytes = plain ? Math.min(file.sizeBytes, TEXT_PREVIEW_READ_BYTES) : file.sizeBytes;
  const bytes = await deps.objectStore.readHead(file.objectKey, readBytes);
  if (!bytes) throw notFound(FILE_NOT_FOUND);
  const preview = await deps.documents.extract(file.mime, bytes).catch(() => {
    throw conflict("Không đọc được nội dung tài liệu này.");
  });
  await recordOpen(deps, file, actorId);
  return { text: preview.text, truncated: preview.truncated || readBytes < file.sizeBytes };
}

export async function getFileDownload(
  deps: Pick<Deps, "db" | "clock" | "ids" | "objectStore" | "eventBus">,
  actorId: string,
  fileId: string,
): Promise<DownloadUrl> {
  const file = await viewableFile(deps, actorId, fileId);
  if (!isFileContentType(file.mime)) throw notFound(FILE_NOT_FOUND);
  const signed = await deps.objectStore.presignGet(file.objectKey, {
    contentType: file.mime,
    contentDisposition: fileContentDisposition(file.mime, file.name),
    ttlSeconds: GET_TTL_SECONDS,
  });
  await recordOpen(deps, file, actorId);
  return { url: signed.url, expiresAt: signed.expiresAt.toISOString() };
}

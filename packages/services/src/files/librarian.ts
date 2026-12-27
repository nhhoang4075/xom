import { can } from "@xom/core/rules";
import { schema } from "@xom/db";
import { FILE_CONTENT_TYPES } from "@xom/protocol";
import { and, desc, eq, gte, ilike, isNotNull, isNull, lte, or, type SQL, sql } from "drizzle-orm";
import { FILE_NOT_FOUND } from "#src/files/file-access.ts";
import { getFile, viewableFile } from "#src/files/file-read.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden, notFound } from "#src/shared/errors.ts";
import { requireMember } from "#src/spaces/spaces.ts";

const { files, users } = schema;
const MAX_SEARCH_RESULTS = 10;

export interface SearchDocumentsFilter {
  query?: string | undefined;
  uploadedBy?: "me" | undefined;
  uploader?: string | undefined;
  createdAfter?: string | undefined;
  createdBefore?: string | undefined;
  contentType?: string | undefined;
}

export interface NpcDocumentSearchResult {
  documentId: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
  uploadedByMe: boolean;
  uploader: { handle: string; displayName: string };
}

export interface ReadableNpcDocument {
  documentId: string;
  spaceId: string;
  name: string;
  contentType: string;
  sizeBytes: number;
  objectKey: string;
  cacheKey: string;
}

export function documentTextCacheKey(spaceId: string, documentId: string): string {
  return `spaces/${spaceId}/files/${documentId}-librarian-cache.gz`;
}

function namePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}

export async function searchDocuments(
  deps: Pick<Deps, "db">,
  actorId: string,
  spaceId: string,
  filter: SearchDocumentsFilter,
): Promise<NpcDocumentSearchResult[]> {
  const query = filter.query?.trim();
  const uploader = filter.uploader?.trim();
  if (query !== undefined && (!query || query.length > 100))
    throw new AppError("validation_failed", "Invalid file name query.");
  if (uploader !== undefined && (!uploader || uploader.length > 100))
    throw new AppError("validation_failed", "Invalid uploader query.");
  const createdAfter = filter.createdAfter ? new Date(filter.createdAfter) : undefined;
  const createdBefore = filter.createdBefore ? new Date(filter.createdBefore) : undefined;
  if (
    (createdAfter && !Number.isFinite(createdAfter.getTime())) ||
    (createdBefore && !Number.isFinite(createdBefore.getTime())) ||
    (createdAfter && createdBefore && createdAfter > createdBefore)
  )
    throw new AppError("validation_failed", "Invalid creation date range.");
  if (
    filter.contentType !== undefined &&
    !(FILE_CONTENT_TYPES as readonly string[]).includes(filter.contentType)
  )
    throw new AppError("validation_failed", "Invalid file content type.");
  const { role } = await requireMember(deps, spaceId, actorId);
  if (!can(role, "file.view")) throw forbidden("You cannot view files in this space.");
  const filters: (SQL | undefined)[] = [
    eq(files.spaceId, spaceId),
    isNull(files.zoneId),
    isNull(files.deletedAt),
    can(role, "file.hide") ? undefined : isNull(files.hiddenAt),
    isNotNull(files.completedAt),
    isNotNull(files.uploadedBy),
    filter.uploadedBy === "me" ? eq(files.uploadedBy, actorId) : undefined,
    query ? sql`${files.name} ilike ${namePattern(query)} escape '\\'` : undefined,
    uploader
      ? or(ilike(users.handle, namePattern(uploader)), ilike(users.displayName, namePattern(uploader)))
      : undefined,
    filter.contentType ? eq(files.mime, filter.contentType) : undefined,
    createdAfter ? gte(files.createdAt, createdAfter) : undefined,
    createdBefore ? lte(files.createdAt, createdBefore) : undefined,
  ];
  const rows = await deps.db
    .select({
      documentId: files.id,
      name: files.name,
      contentType: files.mime,
      sizeBytes: files.sizeBytes,
      createdAt: files.createdAt,
      uploadedByMe: sql<boolean>`${files.uploadedBy} = ${actorId}`,
      uploader: {
        handle: users.handle,
        displayName: users.displayName,
      },
    })
    .from(files)
    .innerJoin(users, eq(files.uploadedBy, users.id))
    .where(and(...filters))
    .orderBy(desc(files.createdAt), desc(files.id))
    .limit(MAX_SEARCH_RESULTS);
  return rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

export async function getDocumentInfo(
  deps: Pick<Deps, "db">,
  actorId: string,
  spaceId: string,
  documentId: string,
) {
  const document = await getFile(deps, actorId, documentId);
  if (document.spaceId !== spaceId) throw notFound(FILE_NOT_FOUND);
  return document;
}

export async function getReadableDocument(
  deps: Pick<Deps, "db">,
  actorId: string,
  spaceId: string,
  documentId: string,
): Promise<ReadableNpcDocument> {
  const file = await viewableFile(deps, actorId, documentId);
  if (file.spaceId !== spaceId) throw notFound(FILE_NOT_FOUND);
  return {
    documentId: file.id,
    spaceId: file.spaceId,
    name: file.name,
    contentType: file.mime,
    sizeBytes: file.sizeBytes,
    objectKey: file.objectKey,
    cacheKey: documentTextCacheKey(file.spaceId, file.id),
  };
}

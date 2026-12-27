import { can, FILES } from "@xom/core/rules";
import {
  FILE_MAGIC_HEAD_BYTES,
  fitsSpaceQuota,
  isAllowedFileType,
  isFileContentType,
  matchesMagicBytes,
} from "@xom/core/rules/files";
import { schema } from "@xom/db";
import {
  CHAT_IMAGE_CONTENT_TYPES,
  type CreateFileRequest,
  type CreateFileResponse,
  type FileDto,
  MAX_FILE_BYTES,
} from "@xom/protocol";
import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import {
  FILE_NOT_FOUND,
  fileUploadKey,
  findFile,
  rejectShelf,
  spaceMaxBytes,
  usedSpaceBytes,
} from "#src/files/file-access.ts";
import { type FileRow, toFileDto } from "#src/files/file-dto.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden, notFound } from "#src/shared/errors.ts";
import { requireMember } from "#src/spaces/spaces.ts";

const { files, spaces } = schema;

const PUT_TTL_SECONDS = FILES.presignedPutTtlMs / 1000;
const TOO_LARGE = "File lớn hơn 25 MB.";
const TYPE_NOT_ALLOWED = "Loại file này không được tải lên tủ tài liệu.";
const QUOTA_FULL = "Tủ tài liệu của xóm đã hết dung lượng.";

export async function createFile(
  deps: Pick<Deps, "db" | "clock" | "ids" | "objectStore">,
  actorId: string,
  spaceId: string,
  input: z.output<typeof CreateFileRequest>,
): Promise<CreateFileResponse> {
  const { role } = await requireMember(deps, spaceId, actorId);
  rejectShelf(input.zoneId);
  if (!can(role, "file.upload")) throw forbidden("Khách không tải file lên được.");
  if (input.sizeBytes > MAX_FILE_BYTES) throw new AppError("file_too_large", TOO_LARGE);
  const { contentType } = input;
  if (
    !isAllowedFileType(contentType, input.name) ||
    (input.source === "chat" && !(CHAT_IMAGE_CONTENT_TYPES as readonly string[]).includes(contentType))
  )
    throw new AppError("file_type_not_allowed", TYPE_NOT_ALLOWED);

  const fileId = deps.ids.uuid();
  const objectKey = `spaces/${spaceId}/files/${fileId}`;
  const now = deps.clock.now();
  await deps.db.transaction(async (tx) => {
    await tx.select({ id: spaces.id }).from(spaces).where(eq(spaces.id, spaceId)).for("update");
    const used = await usedSpaceBytes({ db: tx }, spaceId);
    if (!fitsSpaceQuota(used, input.sizeBytes, await spaceMaxBytes({ db: tx }, spaceId)))
      throw new AppError("quota_exceeded", QUOTA_FULL);
    await tx.insert(files).values({
      id: fileId,
      spaceId,
      zoneId: null,
      folder: input.source === "chat" ? "Từ chat" : input.folder,
      name: input.name,
      objectKey,
      sizeBytes: input.sizeBytes,
      mime: contentType,
      source: input.source,
      uploadedBy: actorId,
      createdAt: now,
      updatedAt: now,
    });
  });
  const store = deps.objectStore;
  const sign = store.presignPutExact?.bind(store) ?? store.presignPut.bind(store);
  const signed = await sign(fileUploadKey(objectKey), contentType, input.sizeBytes, PUT_TTL_SECONDS);
  return {
    fileId,
    uploadUrl: signed.url,
    uploadHeaders: signed.headers,
    expiresAt: new Date(now.getTime() + PUT_TTL_SECONDS * 1000).toISOString(),
  };
}

async function discard(
  deps: Pick<Deps, "db" | "clock" | "objectStore">,
  file: FileRow,
  error: AppError,
): Promise<never> {
  await deps.objectStore.delete(fileUploadKey(file.objectKey));
  const now = deps.clock.now();
  const dropped = await deps.db
    .update(files)
    .set({ deletedAt: now, updatedAt: now })
    .where(and(eq(files.id, file.id), isNull(files.completedAt), isNull(files.deletedAt)))
    .returning({ id: files.id });
  if (dropped.length > 0) await deps.objectStore.delete(file.objectKey);
  throw error;
}

export async function completeFile(
  deps: Pick<Deps, "db" | "clock" | "ids" | "objectStore" | "eventBus">,
  actorId: string,
  fileId: string,
): Promise<FileDto> {
  const file = await findFile(deps, fileId);
  if (!file || file.deletedAt) throw notFound(FILE_NOT_FOUND);
  if (file.uploadedBy !== actorId) {
    if (!file.completedAt) throw notFound(FILE_NOT_FOUND);
    throw forbidden("Chỉ người tải file lên mới báo tải xong được.");
  }
  await requireMember(deps, file.spaceId, actorId);
  if (file.completedAt) return toFileDto(deps, file);

  const uploadKey = fileUploadKey(file.objectKey);
  const meta = await deps.objectStore.head(uploadKey);
  if (!meta) throw new AppError("validation_failed", "File chưa tải lên xong. Hãy thử lại.");
  if (meta.sizeBytes > MAX_FILE_BYTES) return discard(deps, file, new AppError("file_too_large", TOO_LARGE));
  if (meta.sizeBytes !== file.sizeBytes)
    return discard(
      deps,
      file,
      new AppError("validation_failed", "Kích thước file không khớp lúc xin tải lên."),
    );
  const bytes = await deps.objectStore.readHead(uploadKey, file.sizeBytes);
  if (
    !bytes ||
    bytes.length !== file.sizeBytes ||
    !isFileContentType(file.mime) ||
    !matchesMagicBytes(file.mime, bytes.subarray(0, FILE_MAGIC_HEAD_BYTES))
  )
    return discard(deps, file, new AppError("file_type_not_allowed", TYPE_NOT_ALLOWED));
  if (!deps.objectStore.put) throw new Error("object store does not support verified uploads");
  await deps.objectStore.put(file.objectKey, bytes, { contentType: file.mime });

  const now = deps.clock.now();
  const outcome = await deps.db.transaction(async (tx) => {
    await tx.select({ id: spaces.id }).from(spaces).where(eq(spaces.id, file.spaceId)).for("update");
    const used = await usedSpaceBytes({ db: tx }, file.spaceId, file.id);
    if (!fitsSpaceQuota(used, meta.sizeBytes, await spaceMaxBytes({ db: tx }, file.spaceId)))
      return { kind: "full" as const };
    const [row] = await tx
      .update(files)
      .set({ completedAt: now, sizeBytes: meta.sizeBytes, updatedAt: now })
      .where(and(eq(files.id, file.id), isNull(files.completedAt), isNull(files.deletedAt)))
      .returning();
    if (row) return { kind: "completed" as const, row };
    return { kind: "seen" as const, row: await findFile({ db: tx }, file.id) };
  });
  if (outcome.kind === "full") return discard(deps, file, new AppError("quota_exceeded", QUOTA_FULL));
  const completed = outcome.row;
  if (!completed?.completedAt || completed.deletedAt) throw notFound(FILE_NOT_FOUND);
  await deps.objectStore.delete(uploadKey);
  if (outcome.kind === "completed")
    await deps.eventBus.publish({
      busEventId: deps.ids.uuid(),
      type: "file.added",
      v: 1,
      t: now.getTime(),
      spaceId: completed.spaceId,
      data: {
        fileId: completed.id,
        uploaderId: actorId,
        zoneId: completed.zoneId,
        source: completed.source,
        sizeBytes: completed.sizeBytes,
      },
    });
  return toFileDto(deps, completed);
}

import { schema } from "@xom/db";
import type { PhotoUploadRequest, PhotoUploadResponse } from "@xom/protocol";
import { Id } from "@xom/protocol";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, notFound } from "#src/shared/errors.ts";
import { visiblePostCondition } from "#src/social/feed.ts";
import { PHOTO_MAX_BYTES, PHOTO_UPLOAD_TTL_SECONDS } from "#src/users/profile.ts";

const { posts } = schema;

const POST_PHOTO_KEY = /^users\/([^/]+)\/posts\/([^/]+)\.(webp|jpg)$/;

const isUuidV7 = (value: string) => value === value.toLowerCase() && Id.safeParse(value).success;

export function parsePostPhotoKey(key: string) {
  const [, ownerId, photoId, extension] = POST_PHOTO_KEY.exec(key) ?? [];
  if (!ownerId || !photoId || !isUuidV7(ownerId) || !isUuidV7(photoId)) return null;
  const contentType: "image/webp" | "image/jpeg" = extension === "webp" ? "image/webp" : "image/jpeg";
  return { ownerId, contentType };
}

export async function createPostPhotoUpload(
  deps: Pick<Deps, "clock" | "ids" | "objectStore">,
  userId: string,
  input: z.output<typeof PhotoUploadRequest>,
): Promise<PhotoUploadResponse> {
  const extension = input.contentType === "image/webp" ? "webp" : "jpg";
  const photoKey = `users/${userId}/posts/${deps.ids.uuid()}.${extension}`;
  const signed = await deps.objectStore.presignPut(
    photoKey,
    input.contentType,
    PHOTO_MAX_BYTES,
    PHOTO_UPLOAD_TTL_SECONDS,
  );
  const expiresAt = new Date(deps.clock.now().getTime() + PHOTO_UPLOAD_TTL_SECONDS * 1000).toISOString();
  return { uploadUrl: signed.url, uploadHeaders: signed.headers, expiresAt, photoKey };
}

const invalidPhoto = (message: string) => new AppError("validation_failed", message, { field: "photoKeys" });

export async function requireUploadedPostPhotos(
  deps: Pick<Deps, "objectStore">,
  userId: string,
  keys: string[],
): Promise<void> {
  if (new Set(keys).size !== keys.length) throw invalidPhoto("Ảnh bị chọn trùng.");
  for (const key of keys) {
    const photo = parsePostPhotoKey(key);
    if (!photo || photo.ownerId !== userId) throw invalidPhoto("Ảnh không hợp lệ.");
    const meta = await deps.objectStore.head(key);
    if (!meta) throw invalidPhoto("Ảnh chưa được tải lên kho lưu trữ.");
    if (meta.sizeBytes > PHOTO_MAX_BYTES) throw invalidPhoto("Dung lượng ảnh vượt quá 2 MB.");
    if (meta.contentType !== photo.contentType) throw invalidPhoto("Loại ảnh không khớp đuôi file.");
  }
}

export async function requireReadablePostPhoto(
  deps: Pick<Deps, "db">,
  viewerId: string | null,
  key: string,
): Promise<void> {
  const photo = parsePostPhotoKey(key);
  if (!photo) throw notFound();
  if (photo.ownerId === viewerId) return;
  const [row] = await deps.db
    .select({ id: posts.id })
    .from(posts)
    .where(
      and(
        eq(posts.authorId, photo.ownerId),
        sql`EXISTS (SELECT 1 FROM jsonb_array_elements(${posts.media}) item WHERE item->>'photoKey' = ${key})`,
        isNull(posts.deletedAt),
        visiblePostCondition(viewerId),
      ),
    )
    .limit(1);
  if (!row) throw notFound();
}

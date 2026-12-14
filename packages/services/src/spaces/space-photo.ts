import { can } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { PhotoUploadRequest, PhotoUploadResponse } from "@xom/protocol";
import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import type { Deps } from "#src/shared/deps.ts";
import { forbidden, notFound } from "#src/shared/errors.ts";
import { PHOTO_MAX_BYTES, PHOTO_UPLOAD_TTL_SECONDS } from "#src/users/profile.ts";

const { spaces, spaceMembers } = schema;

export async function createSpacePhotoUpload(
  deps: Pick<Deps, "db" | "clock" | "ids" | "objectStore">,
  actorId: string,
  spaceId: string,
  input: z.output<typeof PhotoUploadRequest>,
): Promise<PhotoUploadResponse> {
  const [space] = await deps.db
    .select({ visibility: spaces.visibility })
    .from(spaces)
    .where(and(eq(spaces.id, spaceId), isNull(spaces.deletedAt)))
    .limit(1);
  if (!space) throw notFound("Space not found.");

  const [member] = await deps.db
    .select({ role: spaceMembers.role })
    .from(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, actorId)));
  if (!member) {
    if (space.visibility === "private") throw notFound("Space not found.");
    throw forbidden("Only space owners and admins can upload the space photo.");
  }
  if (!can(member.role, "space.update"))
    throw forbidden("Only space owners and admins can upload the space photo.");

  const extension = input.contentType === "image/webp" ? "webp" : "jpg";
  const photoKey = `spaces/${spaceId}/photo/${deps.ids.uuid()}.${extension}`;
  const signed = await deps.objectStore.presignPut(
    photoKey,
    input.contentType,
    PHOTO_MAX_BYTES,
    PHOTO_UPLOAD_TTL_SECONDS,
  );
  const expiresAt = new Date(deps.clock.now().getTime() + PHOTO_UPLOAD_TTL_SECONDS * 1000).toISOString();
  return { uploadUrl: signed.url, uploadHeaders: signed.headers, expiresAt, photoKey };
}

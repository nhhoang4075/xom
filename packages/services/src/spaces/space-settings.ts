import type { Logger } from "@xom/core/ports/logger";
import { can, requestSpaceTimezone, settleSpaceTimezone } from "@xom/core/rules";
import { schema } from "@xom/db";
import { Id, type Space, type UpdateSpaceRequest } from "@xom/protocol";
import { and, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { readSpaceLevel } from "#src/economy/space-level.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, forbidden, isUniqueViolation, notFound } from "#src/shared/errors.ts";
import { PHOTO_MAX_BYTES } from "#src/users/profile.ts";
import { cancelPendingJoinRequests, publishJoinResolved } from "./join-request-ending.ts";
import { spaceTimezoneColumns, spaceTimezoneState } from "./space-timezone.ts";
import { toSpace } from "./spaces.ts";

const { spaces, spaceMembers } = schema;

function spacePhotoContentType(spaceId: string, key: string): "image/webp" | "image/jpeg" | null {
  const match = /^spaces\/([^/]+)\/photo\/([^/]+)\.(webp|jpg)$/.exec(key);
  if (!match) return null;
  const [, keySpaceId, photoId, extension] = match;
  if (
    !keySpaceId ||
    !photoId ||
    keySpaceId !== spaceId ||
    keySpaceId !== keySpaceId.toLowerCase() ||
    photoId !== photoId.toLowerCase() ||
    !Id.safeParse(keySpaceId).success ||
    !Id.safeParse(photoId).success
  )
    return null;
  return extension === "webp" ? "image/webp" : "image/jpeg";
}

export async function updateSpace(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus" | "objectStore" | "presenceStore"> & {
    logger: Pick<Logger, "warn">;
  },
  actorId: string,
  spaceId: string,
  input: z.output<typeof UpdateSpaceRequest>,
): Promise<Space> {
  const now = deps.clock.now();
  const result = await deps.db.transaction(async (tx) => {
    const [space] = await tx
      .select()
      .from(spaces)
      .where(and(eq(spaces.id, spaceId), isNull(spaces.deletedAt)))
      .for("update");
    if (!space) throw notFound("Không tìm thấy xóm.");
    const [member] = await tx
      .select({ role: spaceMembers.role })
      .from(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, actorId)));
    const role = member?.role ?? null;
    if (!role) {
      if (space.visibility === "private") throw notFound("Không tìm thấy xóm.");
      throw forbidden("Bạn không phải thành viên của xóm này.");
    }
    if (!can(role, "space.update")) throw forbidden("Chỉ chủ xóm và quản trị viên sửa được xóm.");

    const set: Partial<typeof spaces.$inferInsert> = {};
    if (input.name !== undefined) set.name = input.name;
    if (input.description !== undefined) set.description = input.description;
    if (input.visibility !== undefined) set.visibility = input.visibility;

    if (input.slug !== undefined && input.slug !== space.slug) {
      if ((await readSpaceLevel({ db: tx }, spaceId)) < 3)
        throw new AppError("level_required", "Cần xóm cấp 3 để đặt link riêng.", { field: "slug" });
      set.slug = input.slug;
    }

    if (input.joinPolicy !== undefined) {
      if ((input.visibility ?? space.visibility) === "private")
        throw new AppError("validation_failed", "Xóm riêng tư chỉ vào được bằng lời mời.", {
          field: "joinPolicy",
        });
      set.joinPolicy = input.joinPolicy;
    }

    if (input.timezone !== undefined) {
      if (role !== "owner") throw forbidden("Chỉ chủ xóm đổi được múi giờ của xóm.");
      const state = spaceTimezoneState(space);
      if (!state) {
        set.timezone = input.timezone;
        set.timezoneChangedAt = now;
      } else {
        const request = requestSpaceTimezone(state, input.timezone, now.getTime());
        if (request.outcome === "limited")
          throw new AppError("quota_exceeded", "Mỗi ngày chỉ đổi múi giờ của xóm một lần.", {
            field: "timezone",
          });
        if (request.outcome === "changed" || request.state !== state)
          Object.assign(set, spaceTimezoneColumns(request.state));
      }
    }

    if (input.photoKey !== undefined && input.photoKey !== space.photoKey) {
      if (input.photoKey !== null) {
        const expectedContentType = spacePhotoContentType(spaceId, input.photoKey);
        if (!expectedContentType)
          throw new AppError("validation_failed", "The space photo key is invalid.", { field: "photoKey" });
        const meta = await deps.objectStore.head(input.photoKey);
        if (!meta)
          throw new AppError("validation_failed", "The space photo has not been uploaded.", {
            field: "photoKey",
          });
        if (meta.sizeBytes > PHOTO_MAX_BYTES)
          throw new AppError("validation_failed", "The space photo exceeds the 2 MB limit.", {
            field: "photoKey",
          });
        if (meta.contentType !== expectedContentType)
          throw new AppError("validation_failed", "The space photo content type must match its extension.", {
            field: "photoKey",
          });
      }
      set.photoKey = input.photoKey;
    }

    if (Object.keys(set).length === 0) return { row: space, role, oldPhotoKey: null, cancelled: [] };
    const stored = spaceTimezoneState(space);
    if (stored && set.timezone === undefined) {
      const settled = settleSpaceTimezone(stored, now.getTime());
      if (settled !== stored) Object.assign(set, spaceTimezoneColumns(settled));
    }
    const [row] = await tx
      .update(spaces)
      .set({ ...set, updatedAt: now })
      .where(eq(spaces.id, spaceId))
      .returning()
      .catch((error) => {
        if (typeof set.slug === "string" && isUniqueViolation(error))
          throw conflict("Đường dẫn này đã được sử dụng.", { field: "slug" });
        throw error;
      });
    if (!row) throw notFound("Không tìm thấy xóm.");
    const cancelled =
      row.visibility === "private"
        ? await cancelPendingJoinRequests({ db: tx, clock: deps.clock }, spaceId)
        : [];
    return { row, role, oldPhotoKey: set.photoKey !== undefined ? space.photoKey : null, cancelled };
  });
  await publishJoinResolved(deps, result.cancelled);
  if (result.oldPhotoKey) {
    try {
      await deps.objectStore.delete(result.oldPhotoKey);
    } catch (err) {
      deps.logger.warn(`Failed to delete old space photo ${result.oldPhotoKey}`, err);
    }
  }
  return toSpace(deps, result.row, result.role, actorId);
}

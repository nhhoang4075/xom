import type { Logger } from "@xom/core/ports/logger";
import {
  DAY_MS,
  dayIndex,
  displayedStreak,
  handleChangeRetryAt,
  userXpProgress,
  weekIndexOfDay,
} from "@xom/core/rules";
import { listSharedSpacesForProfile, schema } from "@xom/db";
import type {
  Me,
  PhotoUploadRequest,
  PhotoUploadResponse,
  Profile,
  UpdateMeRequest,
  UserSummary,
} from "@xom/protocol";
import { and, count, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, isUniqueViolation, notFound } from "#src/shared/errors.ts";
import { lookOf } from "#src/users/look.ts";

import { getUserSettings } from "#src/users/settings.ts";

const { users, follows, wallets, streaks } = schema;
/** Một dòng bảng `users` đọc từ DB. */
export type UserRow = typeof users.$inferSelect;

/**
 * Đúng nếu `key` là ảnh đại diện nằm dưới tiền tố của chính `userId`, dạng `users/{userId}/photo/{uuidv7}.webp` hoặc `users/{userId}/photo/{uuidv7}.jpg`.
 * Chặn IDOR: không cho gắn ảnh của người khác làm `photoKey` (spec/06 §R2).
 */
export function isOwnPhotoKey(userId: string, key: string): boolean {
  return (
    key.startsWith(`users/${userId}/photo/`) &&
    /^users\/[0-9a-f-]{36}\/photo\/[0-9a-f-]{36}\.(webp|jpg)$/.test(key)
  );
}

/** Dung lượng tối đa của ảnh đại diện: 2 MB (spec/05, spec/06 §6). */
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
/** Thời gian sống của vé tải ảnh đại diện lên kho lưu trữ: 5 phút (300 giây). */
export const PHOTO_UPLOAD_TTL_SECONDS = 5 * 60;

/**
 * Xin vé tải ảnh đại diện lên kho lưu trữ (R2 hoặc disk).
 * Sinh key `users/{userId}/photo/{uuidv7}.{webp|jpg}`, trả vé có hạn 5 phút (300s), giới hạn 2 MB.
 */
export async function createPhotoUpload(
  deps: Pick<Deps, "clock" | "ids" | "objectStore">,
  userId: string,
  input: z.output<typeof PhotoUploadRequest>,
): Promise<PhotoUploadResponse> {
  const ext = input.contentType === "image/webp" ? "webp" : "jpg";
  const photoId = deps.ids.uuid();
  const photoKey = `users/${userId}/photo/${photoId}.${ext}`;
  const signed = await deps.objectStore.presignPut(
    photoKey,
    input.contentType,
    PHOTO_MAX_BYTES,
    PHOTO_UPLOAD_TTL_SECONDS,
  );
  const now = deps.clock.now();
  const expiresAt = new Date(now.getTime() + PHOTO_UPLOAD_TTL_SECONDS * 1000).toISOString();
  return {
    uploadUrl: signed.url,
    uploadHeaders: signed.headers,
    expiresAt,
    photoKey,
  };
}

/**
 * Đổi dòng `users` thành DTO `Me`. Diện mạo thiếu lớp nào thì lấy mặc định; `needsOnboarding` là true khi người dùng chưa lưu diện mạo nào.
 */
export function toMe(u: UserRow): Me {
  const stored = u.look ?? {};
  return {
    userId: u.id,
    handle: u.handle,
    displayName: u.displayName,
    photoKey: u.photoKey,
    bio: u.bio ?? "",
    handleChangedAt: u.handleChangedAt?.toISOString() ?? null,
    look: lookOf(u.id, stored),
    email: u.email ?? "",
    userLevel: 1,
    createdAt: u.createdAt.toISOString(),
    needsOnboarding: Object.keys(stored).length === 0,
  };
}

/**
 * Đổi dòng `users` thành hồ sơ tóm tắt công khai (`userId`, `handle`, `displayName`, `photoKey`), không lộ email.
 */
export function toUserSummary(u: Pick<UserRow, "id" | "handle" | "displayName" | "photoKey">): UserSummary {
  return { userId: u.id, handle: u.handle, displayName: u.displayName, photoKey: u.photoKey };
}

/** Lấy user theo id; trả `null` nếu không có hoặc tài khoản đã bị xoá (`deletedAt`). */
export async function getUserById(deps: Pick<Deps, "db">, userId: string): Promise<UserRow | null> {
  const [u] = await deps.db.select().from(users).where(eq(users.id, userId)).limit(1);
  return u && !u.deletedAt ? u : null;
}

export async function requireProfileUser(deps: Pick<Deps, "db">, userId: string): Promise<void> {
  const user = await getUserById(deps, userId);
  if (!user || user.deletionRequestedAt) throw notFound();
}

/** Lấy hồ sơ của chính người dùng. Ném `not_found` nếu tài khoản không còn. */
export async function getMe(deps: Pick<Deps, "db">, userId: string): Promise<Me> {
  const u = await getUserById(deps, userId);
  if (!u) throw notFound("Không tìm thấy tài khoản.");
  return toMe(u);
}

/**
 * Updates the caller's profile and checks handle changes while holding the user row lock.
 */
export async function updateMe(
  deps: Pick<Deps, "db" | "clock"> & Partial<Pick<Deps, "objectStore">> & { logger: Pick<Logger, "warn"> },
  userId: string,
  patch: z.output<typeof UpdateMeRequest>,
): Promise<Me> {
  const currentUser = await getUserById(deps, userId);
  if (!currentUser) throw notFound("Không tìm thấy tài khoản.");
  const oldPhotoKey = currentUser.photoKey;

  const set: Partial<typeof users.$inferInsert> = {};
  if (patch.handle !== undefined) set.handle = patch.handle;
  if (patch.displayName !== undefined) set.displayName = patch.displayName;
  if (patch.bio !== undefined) set.bio = patch.bio;
  if (patch.photoKey !== undefined) {
    if (!deps.objectStore) {
      throw new Error("objectStore is required when patch.photoKey is provided");
    }
    if (patch.photoKey !== null) {
      if (!isOwnPhotoKey(userId, patch.photoKey))
        throw new AppError("validation_failed", "Ảnh đại diện không hợp lệ.", { field: "photoKey" });
      const meta = await deps.objectStore.head(patch.photoKey);
      if (!meta)
        throw new AppError("validation_failed", "Ảnh đại diện chưa được tải lên kho lưu trữ.", {
          field: "photoKey",
        });
      if (meta.sizeBytes > PHOTO_MAX_BYTES)
        throw new AppError("validation_failed", "Dung lượng ảnh vượt quá 2 MB.", { field: "photoKey" });
      if (patch.photoKey.endsWith(".webp") && meta.contentType !== "image/webp")
        throw new AppError("validation_failed", "Loại ảnh không khớp đuôi file .webp.", {
          field: "photoKey",
        });
      if (patch.photoKey.endsWith(".jpg") && meta.contentType !== "image/jpeg")
        throw new AppError("validation_failed", "Loại ảnh không khớp đuôi file .jpg.", { field: "photoKey" });
      set.photoKey = patch.photoKey;
    } else {
      set.photoKey = null;
    }
  }

  if (Object.keys(set).length === 0) return toMe(currentUser);

  try {
    const [u] = await deps.db.transaction(async (tx) => {
      const [lockedUser] = await tx.select().from(users).where(eq(users.id, userId)).for("update").limit(1);
      if (!lockedUser || lockedUser.deletedAt) throw notFound("Không tìm thấy tài khoản.");

      if (patch.handle !== undefined && patch.handle !== lockedUser.handle) {
        const now = deps.clock.now();
        const retryAt = handleChangeRetryAt(lockedUser.handleChangedAt?.getTime() ?? null, now.getTime());
        if (retryAt !== null) {
          throw new AppError("rate_limited", "Tên người dùng chỉ có thể đổi lại sau 30 ngày.", {
            retryAt: new Date(retryAt).toISOString(),
            retryAfterMs: retryAt - now.getTime(),
          });
        }
        set.handleChangedAt = now;
      }

      return tx.update(users).set(set).where(eq(users.id, userId)).returning();
    });
    if (!u) throw notFound("Không tìm thấy tài khoản.");

    if (deps.objectStore && patch.photoKey !== undefined && oldPhotoKey && oldPhotoKey !== patch.photoKey) {
      try {
        await deps.objectStore.delete(oldPhotoKey);
      } catch (err) {
        deps.logger.warn(`Failed to delete old photo ${oldPhotoKey}`, err);
      }
    }

    return toMe(u);
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("handle_taken", "Tên người dùng này đã có người dùng.");
    if (e instanceof Error && /users_handle_format/.test(String(e.cause ?? e.message)))
      throw new AppError("validation_failed", "Tên người dùng chỉ gồm chữ thường, số và dấu gạch dưới.");
    throw e;
  }
}

/** Lấy user theo handle; trả `null` nếu không có hoặc tài khoản đã bị xoá (`deletedAt`). */
export async function getUserByHandle(deps: Pick<Deps, "db">, handle: string): Promise<UserRow | null> {
  const [u] = await deps.db.select().from(users).where(eq(users.handle, handle)).limit(1);
  return u && !u.deletedAt ? u : null;
}

/**
 * Lấy hồ sơ công khai của một user theo handle.
 * Đếm số người theo dõi và đang theo dõi. `followedByMe` trả null nếu người xem chưa đăng nhập.
 * Ném `not_found` nếu không tìm thấy hoặc tài khoản đã bị xoá. Không bao giờ trả email.
 */
export async function getProfile(
  deps: Pick<Deps, "db" | "clock">,
  handle: string,
  viewerUserId?: string | null,
): Promise<Profile> {
  const u = await getUserByHandle(deps, handle);
  if (!u) throw notFound("Không tìm thấy người dùng.");

  const now = deps.clock.now();
  const [
    followersRows,
    followingRows,
    xpRows,
    streakRows,
    settings,
    viewerFollows,
    targetFollows,
    sharedSpaceRows,
  ] = await Promise.all([
    deps.db
      .select({ count: count() })
      .from(follows)
      .innerJoin(users, eq(users.id, follows.followerId))
      .where(and(eq(follows.targetKind, "user"), eq(follows.targetUserId, u.id), isNull(users.deletedAt))),
    deps.db
      .select({ count: count() })
      .from(follows)
      .innerJoin(users, eq(users.id, follows.targetUserId))
      .where(and(eq(follows.targetKind, "user"), eq(follows.followerId, u.id), isNull(users.deletedAt))),
    deps.db
      .select({ balance: wallets.balance })
      .from(wallets)
      .where(and(eq(wallets.userId, u.id), eq(wallets.currency, "xp")))
      .limit(1),
    deps.db
      .select({
        current: streaks.current,
        best: streaks.best,
        lastDay: streaks.lastDay,
        freezesLeft: streaks.freezesLeft,
      })
      .from(streaks)
      .where(eq(streaks.userId, u.id))
      .limit(1),
    getUserSettings(deps, u.id, now.getTime()),
    viewerUserId
      ? deps.db
          .select({ id: follows.id })
          .from(follows)
          .where(
            and(
              eq(follows.followerId, viewerUserId),
              eq(follows.targetKind, "user"),
              eq(follows.targetUserId, u.id),
            ),
          )
          .limit(1)
      : Promise.resolve([]),
    viewerUserId
      ? deps.db
          .select({ id: follows.id })
          .from(follows)
          .where(
            and(
              eq(follows.followerId, u.id),
              eq(follows.targetKind, "user"),
              eq(follows.targetUserId, viewerUserId),
            ),
          )
          .limit(1)
      : Promise.resolve([]),
    viewerUserId && viewerUserId !== u.id
      ? listSharedSpacesForProfile(deps.db, viewerUserId, u.id)
      : Promise.resolve([]),
  ]);
  const followersRes = followersRows[0];
  const followingRes = followingRows[0];
  const xpWallet = xpRows[0];
  const streakRow = streakRows[0];
  const lastDay = streakRow?.lastDay
    ? Math.floor(Date.parse(`${streakRow.lastDay}T00:00:00.000Z`) / DAY_MS)
    : null;
  const currentStreak = displayedStreak(
    {
      current: streakRow?.current ?? 0,
      best: streakRow?.best ?? 0,
      lastDay,
      freezesLeft: streakRow?.freezesLeft ?? 0,
      freezeWeek: lastDay === null ? null : weekIndexOfDay(lastDay),
    },
    dayIndex(now.getTime(), settings.timeZone),
  );
  const xpProgress = userXpProgress(xpWallet?.balance ?? 0);
  const followedByMe: boolean | null = viewerUserId ? Boolean(viewerFollows[0]) : null;

  const followsMe: boolean | null = viewerUserId ? Boolean(targetFollows[0]) : null;

  // TODO(spec/02-domain §blocks): Filter blocked pairs before returning sharedSpaces when user blocks are implemented.
  const sharedSpaces = sharedSpaceRows.map(({ spaceId, name }) => ({ spaceId, name, lastVisitedAt: null }));

  const stored = u.look ?? {};
  return {
    userId: u.id,
    handle: u.handle,
    displayName: u.displayName,
    photoKey: u.photoKey,
    bio: u.bio ?? "",
    look: lookOf(u.id, stored),
    ...xpProgress,
    streak: { current: currentStreak, alive: currentStreak > 0 },
    followerCount: Number(followersRes?.count ?? 0),
    followingCount: Number(followingRes?.count ?? 0),
    followedByMe,
    followsMe,
    createdAt: u.createdAt.toISOString(),
    sharedSpaces,
  };
}

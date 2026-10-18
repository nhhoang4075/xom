import { DEFAULT_LOOK } from "@xom/core/catalog/wearables";
import { schema } from "@xom/db";
import type { Look, UserSummary } from "@xom/protocol";
import { eq } from "drizzle-orm";
import type { Deps } from "./deps.ts";
import type { Me, UpdateMeRequest } from "./dto.ts";
import { AppError, isUniqueViolation, notFound } from "./errors.ts";

const { users } = schema;
/** Một dòng bảng `users` đọc từ DB. */
export type UserRow = typeof users.$inferSelect;

const defaultLook: Look = {
  body: DEFAULT_LOOK.body.itemKey,
  skin: DEFAULT_LOOK.skin.itemKey,
  eyes: DEFAULT_LOOK.eyes.itemKey,
  hair: DEFAULT_LOOK.hair.itemKey,
  top: DEFAULT_LOOK.top.itemKey,
  bottom: DEFAULT_LOOK.bottom.itemKey,
  shoes: DEFAULT_LOOK.shoes.itemKey,
  accessory: null,
};

/**
 * Đúng nếu `key` là ảnh đại diện nằm dưới tiền tố của chính `userId`, dạng `users/{userId}/photo/{uuidv7}.webp`.
 * Chặn IDOR: không cho gắn ảnh của người khác làm `photoKey` (spec/06 §R2).
 */
export function isOwnPhotoKey(userId: string, key: string): boolean {
  return (
    key.startsWith(`users/${userId}/photo/`) && /^users\/[0-9a-f-]{36}\/photo\/[0-9a-f-]{36}\.webp$/.test(key)
  );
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
    look: { ...defaultLook, ...(stored as Partial<Look>) },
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

/** Lấy hồ sơ của chính người dùng. Ném `not_found` nếu tài khoản không còn. */
export async function getMe(deps: Pick<Deps, "db">, userId: string): Promise<Me> {
  const u = await getUserById(deps, userId);
  if (!u) throw notFound("Không tìm thấy tài khoản.");
  return toMe(u);
}

/**
 * Sửa hồ sơ của chính mình (`handle`, `displayName`, `bio`, `photoKey`); không có trường nào thì trả hồ sơ hiện tại.
 * `photoKey` phải null hoặc nằm dưới tiền tố của chính user, không thì `validation_failed`. `handle` trùng thì `handle_taken`; sai định dạng thì `validation_failed`.
 */
export async function updateMe(deps: Pick<Deps, "db">, userId: string, patch: UpdateMeRequest): Promise<Me> {
  const set: Partial<typeof users.$inferInsert> = {};
  if (patch.handle !== undefined) set.handle = patch.handle;
  if (patch.displayName !== undefined) set.displayName = patch.displayName;
  if (patch.bio !== undefined) set.bio = patch.bio;
  if (patch.photoKey !== undefined) {
    // IDOR guard: only keys under this user's own prefix (spec/06-data.md, R2 layout) may be attached
    if (patch.photoKey !== null && !isOwnPhotoKey(userId, patch.photoKey))
      throw new AppError("validation_failed", "Ảnh đại diện không hợp lệ.", { field: "photoKey" });
    set.photoKey = patch.photoKey;
  }
  if (Object.keys(set).length === 0) return getMe(deps, userId);
  try {
    const [u] = await deps.db.update(users).set(set).where(eq(users.id, userId)).returning();
    if (!u) throw notFound("Không tìm thấy tài khoản.");
    return toMe(u);
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("handle_taken", "Tên người dùng này đã có người dùng.");
    // users_handle_format allows [a-z0-9_] only; protocol Handle also allows "."
    if (e instanceof Error && /users_handle_format/.test(String(e.cause ?? e.message)))
      throw new AppError("validation_failed", "Tên người dùng chỉ gồm chữ thường, số và dấu gạch dưới.");
    throw e;
  }
}

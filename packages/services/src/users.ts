import { DEFAULT_LOOK } from "@xom/core/catalog/wearables";
import { schema } from "@xom/db";
import type { Look, UserSummary } from "@xom/protocol";
import { eq } from "drizzle-orm";
import type { Deps } from "./deps.ts";
import type { Me, UpdateMeRequest } from "./dto.ts";
import { AppError, isUniqueViolation, notFound } from "./errors.ts";

const { users } = schema;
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

export function toUserSummary(u: Pick<UserRow, "id" | "handle" | "displayName" | "photoKey">): UserSummary {
  return { userId: u.id, handle: u.handle, displayName: u.displayName, photoKey: u.photoKey };
}

export async function getUserById(deps: Pick<Deps, "db">, userId: string): Promise<UserRow | null> {
  const [u] = await deps.db.select().from(users).where(eq(users.id, userId)).limit(1);
  return u && !u.deletedAt ? u : null;
}

export async function getMe(deps: Pick<Deps, "db">, userId: string): Promise<Me> {
  const u = await getUserById(deps, userId);
  if (!u) throw notFound("Không tìm thấy tài khoản.");
  return toMe(u);
}

export async function updateMe(deps: Pick<Deps, "db">, userId: string, patch: UpdateMeRequest): Promise<Me> {
  const set: Partial<typeof users.$inferInsert> = {};
  if (patch.handle !== undefined) set.handle = patch.handle;
  if (patch.displayName !== undefined) set.displayName = patch.displayName;
  if (patch.bio !== undefined) set.bio = patch.bio;
  if (patch.photoKey !== undefined) set.photoKey = patch.photoKey;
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

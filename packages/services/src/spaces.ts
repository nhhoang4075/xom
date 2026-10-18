import type { Role } from "@xom/core/rules";
import { schema } from "@xom/db";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import type { Deps } from "./deps.ts";
import type { CreateSpaceRequest, Space } from "./dto.ts";
import { AppError, forbidden, notFound } from "./errors.ts";

const { spaces, spaceMembers } = schema;
export type SpaceRow = typeof spaces.$inferSelect;

/** Template keys that exist (spec/12-world.md §8). Maps are served by apps/web; the key is all api needs. */
export const TEMPLATE_KEYS = ["team_office", "club_house", "class_hall", "cozy_house"] as const;

export async function memberCount(deps: Pick<Deps, "db">, spaceId: string): Promise<number> {
  const [r] = await deps.db
    .select({ n: count() })
    .from(spaceMembers)
    .where(eq(spaceMembers.spaceId, spaceId));
  return r?.n ?? 0;
}

export async function toSpace(deps: Pick<Deps, "db">, s: SpaceRow, myRole: Role | null): Promise<Space> {
  return {
    spaceId: s.id,
    name: s.name,
    slug: s.slug,
    description: s.description ?? "",
    templateKey: s.templateKey,
    visibility: s.visibility,
    photoKey: s.photoKey,
    // level and stars come from the economy slice; a new xóm is level 1 with the minimum rating
    spaceLevel: 1,
    stars: { utility: 0, scenery: 0, total: 1 },
    memberCount: await memberCount(deps, s.id),
    // presence lives in apps/world (Redis); api does not know it
    onlineCount: 0,
    myRole,
    createdAt: s.createdAt.toISOString(),
  };
}

export async function getRole(deps: Pick<Deps, "db">, spaceId: string, userId: string): Promise<Role | null> {
  const [m] = await deps.db
    .select({ role: spaceMembers.role })
    .from(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId)))
    .limit(1);
  return m?.role ?? null;
}

export async function findSpace(deps: Pick<Deps, "db">, spaceId: string): Promise<SpaceRow | null> {
  const [s] = await deps.db
    .select()
    .from(spaces)
    .where(and(eq(spaces.id, spaceId), isNull(spaces.deletedAt)))
    .limit(1);
  return s ?? null;
}

/** Space plus the caller's role; not a member of a live space → 403, missing space → 404. */
export async function requireMember(
  deps: Pick<Deps, "db">,
  spaceId: string,
  userId: string,
): Promise<{ space: SpaceRow; role: Role }> {
  const space = await findSpace(deps, spaceId);
  if (!space) throw notFound("Không tìm thấy xóm.");
  const role = await getRole(deps, spaceId, userId);
  if (!role) throw forbidden("Bạn không phải thành viên của xóm này.");
  return { space, role };
}

export async function createSpace(deps: Deps, userId: string, input: CreateSpaceRequest): Promise<Space> {
  if (!(TEMPLATE_KEYS as readonly string[]).includes(input.templateKey))
    throw new AppError("validation_failed", "Mẫu xóm không tồn tại.", { templateKey: input.templateKey });
  const [owned] = await deps.db
    .select({ n: count() })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .where(and(eq(spaceMembers.userId, userId), eq(spaceMembers.role, "owner"), isNull(spaces.deletedAt)));
  if ((owned?.n ?? 0) >= deps.config.maxOwnedSpaces)
    throw new AppError("quota_exceeded", `Bạn chỉ làm chủ tối đa ${deps.config.maxOwnedSpaces} xóm.`);

  const spaceId = deps.ids.uuid();
  const row = await deps.db.transaction(async (tx) => {
    const [s] = await tx
      .insert(spaces)
      .values({
        id: spaceId,
        name: input.name,
        description: input.description,
        visibility: input.visibility,
        templateKey: input.templateKey,
        createdBy: userId,
      })
      .returning();
    await tx.insert(spaceMembers).values({ spaceId, userId, role: "owner" });
    if (!s) throw new Error("space insert failed");
    return s;
  });
  return toSpace(deps, row, "owner");
}

export async function listMySpaces(deps: Deps, userId: string) {
  const rows = await deps.db
    .select({
      space: spaces,
      role: spaceMembers.role,
      settings: spaceMembers.settings,
      joined: spaceMembers.createdAt,
    })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .where(and(eq(spaceMembers.userId, userId), isNull(spaces.deletedAt)))
    .orderBy(desc(spaceMembers.createdAt));
  const items = await Promise.all(
    rows.map(async (r) => ({
      space: await toSpace(deps, r.space, r.role),
      memberSettings: toMemberSettings(r.settings, r.joined),
    })),
  );
  // pinned first, then newest
  items.sort((a, b) => Number(b.memberSettings.pinned) - Number(a.memberSettings.pinned));
  return { items };
}

function toMemberSettings(raw: Record<string, unknown>, updatedAt: Date) {
  return {
    version: 1,
    revision: typeof raw.revision === "number" ? raw.revision : 0,
    muteSpace: raw.muteSpace === true,
    muteSpaceChat: raw.muteSpaceChat === true,
    pinned: raw.pinned === true,
    updatedAt: updatedAt.toISOString(),
  };
}

/** public/unlisted: anyone; private: members only (404 otherwise, so existence is not leaked). */
export async function getSpace(deps: Deps, spaceId: string, viewerId: string | null): Promise<Space> {
  const space = await findSpace(deps, spaceId);
  if (!space) throw notFound("Không tìm thấy xóm.");
  const role = viewerId ? await getRole(deps, spaceId, viewerId) : null;
  if (space.visibility === "private" && !role) throw notFound("Không tìm thấy xóm.");
  return toSpace(deps, space, role);
}

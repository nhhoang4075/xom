import { can } from "@xom/core/rules";
import { type Db, schema } from "@xom/db";
import type { BanRequest } from "@xom/protocol";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { z } from "zod";
import type { Deps } from "#src/shared/deps.ts";
import { forbidden, notFound } from "#src/shared/errors.ts";
import { publishMemberLeft } from "./member-left.ts";

const { spaces, spaceMembers, spaceBans, zones, zoneAccess } = schema;

async function lockBanManager(
  db: Pick<Db, "select">,
  actorId: string,
  spaceId: string,
  targetId: string | null,
) {
  const [space] = await db
    .select()
    .from(spaces)
    .where(and(eq(spaces.id, spaceId), isNull(spaces.deletedAt)))
    .for("update");
  if (!space) throw notFound("Không tìm thấy xóm.");
  const members = await db
    .select({ userId: spaceMembers.userId, role: spaceMembers.role })
    .from(spaceMembers)
    .where(
      and(
        eq(spaceMembers.spaceId, spaceId),
        inArray(spaceMembers.userId, targetId ? [actorId, targetId] : [actorId]),
      ),
    )
    .orderBy(asc(spaceMembers.userId))
    .for("update");
  const actor = members.find((member) => member.userId === actorId);
  if (!actor && space.visibility === "private") throw notFound("Không tìm thấy xóm.");
  if (!actor || (actor.role !== "owner" && actor.role !== "admin"))
    throw forbidden("Chỉ chủ xóm và quản lý được quản lý người bị cấm.");
  return { actor, target: targetId ? members.find((member) => member.userId === targetId) : undefined };
}

export async function banMember(
  deps: Pick<Deps, "db" | "eventBus" | "ids" | "clock">,
  actorId: string,
  spaceId: string,
  input: z.output<typeof BanRequest>,
): Promise<void> {
  await deps.db.transaction(async (tx) => {
    const { actor, target } = await lockBanManager(tx, actorId, spaceId, input.userId);
    if (target && !can(actor.role, "member.ban", { targetRole: target.role }))
      throw forbidden("Bạn không cấm được người có vai trò ngang hoặc cao hơn mình.");
    const [existing] = await tx
      .select()
      .from(spaceBans)
      .where(and(eq(spaceBans.spaceId, spaceId), eq(spaceBans.userId, input.userId)));
    if (!target && !existing) throw notFound("Không tìm thấy thành viên.");
    await tx
      .insert(spaceBans)
      .values({ spaceId, userId: input.userId, bannedBy: actorId, reason: input.reason })
      .onConflictDoNothing();
    await tx
      .delete(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, input.userId)));
    await tx
      .delete(zoneAccess)
      .where(
        and(
          eq(zoneAccess.userId, input.userId),
          inArray(
            zoneAccess.zoneId,
            tx.select({ id: zones.id }).from(zones).where(eq(zones.spaceId, spaceId)),
          ),
        ),
      );
  });
  await publishMemberLeft(deps, spaceId, input.userId, "banned");
}

export async function unbanMember(
  deps: Pick<Deps, "db">,
  actorId: string,
  spaceId: string,
  userId: string,
): Promise<void> {
  await deps.db.transaction(async (tx) => {
    await lockBanManager(tx, actorId, spaceId, null);
    await tx.delete(spaceBans).where(and(eq(spaceBans.spaceId, spaceId), eq(spaceBans.userId, userId)));
  });
}

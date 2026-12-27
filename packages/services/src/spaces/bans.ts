import { can } from "@xom/core/rules";
import { type DbOrTx, schema } from "@xom/db";
import type { BanRequest, EndpointMap, SpaceBan } from "@xom/protocol";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { z } from "zod";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { forbidden, notFound } from "#src/shared/errors.ts";
import { cancelPendingJoinRequests, publishJoinResolved } from "#src/spaces/join-request-ending.ts";
import { publishMemberLeft } from "#src/spaces/member-left.ts";
import { getRole, requireMember } from "#src/spaces/spaces.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { spaceBans, spaceMembers, spaces, users, zoneAccess, zones } = schema;

async function requireBanManager(deps: { db: DbOrTx }, spaceId: string, actorId: string) {
  const { role } = await requireMember(deps, spaceId, actorId);
  if (!can(role, "member.ban", { targetRole: "guest" }))
    throw forbidden("Chỉ chủ xóm và quản trị viên quản lý được người bị cấm.");
  return role;
}

async function lockSpace(tx: DbOrTx, spaceId: string): Promise<void> {
  await tx
    .select({ id: spaces.id })
    .from(spaces)
    .where(and(eq(spaces.id, spaceId), isNull(spaces.deletedAt)))
    .for("update");
}

export async function banMember(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  actorId: string,
  spaceId: string,
  input: z.output<typeof BanRequest>,
): Promise<void> {
  const { userId } = input;
  const cancelled = await deps.db.transaction(async (tx) => {
    await lockSpace(tx, spaceId);
    const actorRole = await requireBanManager({ db: tx }, spaceId, actorId);
    const targetRole = (await getRole({ db: tx }, spaceId, userId)) ?? "guest";
    if (!can(actorRole, "member.ban", { targetRole }))
      throw forbidden("Bạn không cấm được người có vai trò ngang hoặc cao hơn mình.");
    const [target] = await tx
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.id, userId), isNull(users.deletedAt)));
    if (!target) throw notFound("Không tìm thấy người này.");

    await tx
      .insert(spaceBans)
      .values({ spaceId, userId, bannedBy: actorId, reason: input.reason, createdAt: deps.clock.now() })
      .onConflictDoNothing();
    await tx
      .delete(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId)));
    await tx
      .delete(zoneAccess)
      .where(
        and(
          eq(zoneAccess.userId, userId),
          inArray(
            zoneAccess.zoneId,
            tx.select({ id: zones.id }).from(zones).where(eq(zones.spaceId, spaceId)),
          ),
        ),
      );
    return cancelPendingJoinRequests({ db: tx, clock: deps.clock }, spaceId, userId);
  });
  await publishMemberLeft(deps, spaceId, userId, "banned");
  await publishJoinResolved(deps, cancelled);
}

export async function unbanMember(
  deps: Pick<Deps, "db">,
  actorId: string,
  spaceId: string,
  userId: string,
): Promise<void> {
  await deps.db.transaction(async (tx) => {
    await lockSpace(tx, spaceId);
    await requireBanManager({ db: tx }, spaceId, actorId);
    await tx.delete(spaceBans).where(and(eq(spaceBans.spaceId, spaceId), eq(spaceBans.userId, userId)));
  });
}

export async function listSpaceBans(
  deps: { db: Deps["db"]; config: Pick<Deps["config"], "cursorSecret"> },
  actorId: string,
  spaceId: string,
  query: z.output<EndpointMap["listSpaceBans"]["query"]>,
): Promise<{ items: SpaceBan[]; nextCursor: string | null }> {
  await requireBanManager(deps, spaceId, actorId);
  const after = query.cursor
    ? await decodeCursor(deps.config.cursorSecret, "space_bans", query.cursor)
    : null;
  const banner = alias(users, "banner");
  const rows = await deps.db
    .select({ ban: spaceBans, user: users, banner, createdAtRaw: sql<string>`${spaceBans.createdAt}::text` })
    .from(spaceBans)
    .innerJoin(users, eq(users.id, spaceBans.userId))
    .leftJoin(banner, eq(banner.id, spaceBans.bannedBy))
    .where(
      and(
        eq(spaceBans.spaceId, spaceId),
        after
          ? sql`(${spaceBans.createdAt}, ${spaceBans.userId}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(spaceBans.createdAt), desc(spaceBans.userId))
    .limit(query.limit + 1);
  const pageRows = rows.slice(0, query.limit);
  const last = pageRows.at(-1);
  return {
    items: pageRows.map((row) => ({
      user: toUserSummary(row.user),
      bannedBy: row.banner && toUserSummary(row.banner),
      reason: row.ban.reason,
      createdAt: row.ban.createdAt.toISOString(),
    })),
    nextCursor:
      rows.length > query.limit && last
        ? await encodeCursor(deps.config.cursorSecret, "space_bans", {
            sortKey: last.createdAtRaw,
            id: last.ban.userId,
          })
        : null,
  };
}

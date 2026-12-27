import { schema } from "@xom/db";
import type { EndpointMap, Member, Space } from "@xom/protocol";
import { and, count, desc, eq, ilike, inArray, isNull, ne, sql } from "drizzle-orm";
import type { z } from "zod";
import { readSpaceLevels } from "#src/economy/space-level.ts";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden, notFound } from "#src/shared/errors.ts";
import { cancelPendingJoinRequests, publishJoinResolved } from "./join-request-ending.ts";
import { toMember } from "./members.ts";
import { memberCounts, toSpace } from "./spaces.ts";
import { maxMembersOf } from "./templates.ts";

const { spaces, spaceMembers, spaceBans } = schema;

export async function listSpaces(
  deps: Pick<Deps, "db" | "config" | "clock" | "presenceStore">,
  viewerId: string | null,
  query: z.output<EndpointMap["listSpaces"]["query"]>,
): Promise<{ items: Space[]; nextCursor: string | null }> {
  const after = query.cursor ? await decodeCursor(deps.config.cursorSecret, "spaces", query.cursor) : null;
  const search = query.q?.trim().replace(/[\\%_]/g, "\\$&");
  const rows = await deps.db
    .select({ space: spaces, createdAtRaw: sql<string>`${spaces.createdAt}::text` })
    .from(spaces)
    .where(
      and(
        isNull(spaces.deletedAt),
        query.slug
          ? and(eq(spaces.slug, query.slug), ne(spaces.visibility, "private"))
          : eq(spaces.visibility, "public"),
        search ? ilike(spaces.name, `%${search}%`) : undefined,
        after
          ? sql`(${spaces.createdAt}, ${spaces.id}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(spaces.createdAt), desc(spaces.id))
    .limit(query.limit + 1);
  const pageRows = rows.slice(0, query.limit);
  const last = pageRows.at(-1);
  const memberships =
    viewerId && pageRows.length
      ? await deps.db
          .select({ spaceId: spaceMembers.spaceId, role: spaceMembers.role })
          .from(spaceMembers)
          .where(
            and(
              eq(spaceMembers.userId, viewerId),
              inArray(
                spaceMembers.spaceId,
                pageRows.map(({ space }) => space.id),
              ),
            ),
          )
      : [];
  const roles = new Map(memberships.map((member) => [member.spaceId, member.role]));
  const spaceIds = pageRows.map(({ space }) => space.id);
  const [counts, levels, onlineCounts] = await Promise.all([
    memberCounts(deps, spaceIds),
    readSpaceLevels(deps, spaceIds),
    (async () => {
      if (spaceIds.length === 0) return new Map<string, number>();
      const memberships = await deps.db
        .select({ spaceId: spaceMembers.spaceId, userId: spaceMembers.userId })
        .from(spaceMembers)
        .where(inArray(spaceMembers.spaceId, spaceIds));
      const usersBySpace = new Map<string, string[]>();
      for (const { spaceId, userId } of memberships) {
        const userIds = usersBySpace.get(spaceId) ?? [];
        userIds.push(userId);
        usersBySpace.set(spaceId, userIds);
      }
      const entries = await Promise.all(
        spaceIds.map(
          async (spaceId) =>
            [
              spaceId,
              (await deps.presenceStore.getMany(spaceId, usersBySpace.get(spaceId) ?? [])).size,
            ] as const,
        ),
      );
      return new Map(entries);
    })(),
  ]);
  return {
    items: await Promise.all(
      pageRows.map(async ({ space }) => {
        const dto = await toSpace(
          deps,
          space,
          roles.get(space.id) ?? null,
          counts.get(space.id) ?? 0,
          levels.get(space.id) ?? 1,
        );
        return { ...dto, onlineCount: onlineCounts.get(space.id) ?? 0 };
      }),
    ),
    nextCursor:
      rows.length > query.limit && last
        ? await encodeCursor(deps.config.cursorSecret, "spaces", {
            sortKey: last.createdAtRaw,
            id: last.space.id,
          })
        : null,
  };
}

export async function joinSpace(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  userId: string,
  spaceId: string,
): Promise<Member> {
  const { joined, cancelled } = await deps.db.transaction(async (tx) => {
    const [space] = await tx
      .select()
      .from(spaces)
      .where(and(eq(spaces.id, spaceId), isNull(spaces.deletedAt)))
      .for("update");
    if (!space || space.visibility === "private") throw notFound("Không tìm thấy xóm.");
    const [ban] = await tx
      .select({ userId: spaceBans.userId })
      .from(spaceBans)
      .where(and(eq(spaceBans.spaceId, spaceId), eq(spaceBans.userId, userId)));
    if (ban) throw forbidden("Bạn đã bị cấm khỏi xóm này.");
    const [existing] = await tx
      .select({ userId: spaceMembers.userId })
      .from(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId)));
    if (!existing) {
      if (space.joinPolicy === "approval")
        throw forbidden("Xóm này cần được duyệt. Hãy gửi yêu cầu tham gia.");
      const [total] = await tx
        .select({ value: count() })
        .from(spaceMembers)
        .where(eq(spaceMembers.spaceId, spaceId));
      if ((total?.value ?? 0) >= maxMembersOf(space.templateKey))
        throw new AppError("quota_exceeded", "Xóm đã đủ số thành viên tối đa.");
    }
    await tx.insert(spaceMembers).values({ spaceId, userId, role: "member" }).onConflictDoNothing();
    const cancelled = await cancelPendingJoinRequests({ db: tx, clock: deps.clock }, spaceId, userId);
    const [member] = await tx
      .select({ user: schema.users, role: spaceMembers.role, joinedAt: spaceMembers.createdAt })
      .from(spaceMembers)
      .innerJoin(schema.users, eq(schema.users.id, spaceMembers.userId))
      .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId)));
    if (!member) throw notFound("Không tìm thấy thành viên.");
    return { joined: toMember(member), cancelled };
  });
  await publishJoinResolved(deps, cancelled);
  return joined;
}

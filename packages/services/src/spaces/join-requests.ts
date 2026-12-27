import { can, joinRequestRetryAfterMs } from "@xom/core/rules";
import { type DbOrTx, schema } from "@xom/db";
import type { EndpointMap, JoinRequest, ResolveJoinRequestRequest } from "@xom/protocol";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, forbidden, notFound } from "#src/shared/errors.ts";
import { type JoinRequestRow, publishJoinResolved } from "#src/spaces/join-request-ending.ts";
import { findSpace, getRole, requireMember } from "#src/spaces/spaces.ts";
import { maxMembersOf } from "#src/spaces/templates.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { joinRequests, spaceBans, spaceMembers, spaces, users } = schema;

function toJoinRequest(row: JoinRequestRow, user: typeof users.$inferSelect): JoinRequest {
  return {
    joinRequestId: row.id,
    spaceId: row.spaceId,
    user: toUserSummary(user),
    state: row.state,
    createdAt: row.createdAt.toISOString(),
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
    resolvedBy: row.resolvedBy,
  };
}

async function withRequester(deps: Pick<Deps, "db">, row: JoinRequestRow): Promise<JoinRequest> {
  const [user] = await deps.db.select().from(users).where(eq(users.id, row.userId)).limit(1);
  if (!user) throw notFound("Không tìm thấy yêu cầu tham gia.");
  return toJoinRequest(row, user);
}

async function isBanned(deps: { db: DbOrTx }, spaceId: string, userId: string): Promise<boolean> {
  const [ban] = await deps.db
    .select({ userId: spaceBans.userId })
    .from(spaceBans)
    .where(and(eq(spaceBans.spaceId, spaceId), eq(spaceBans.userId, userId)))
    .limit(1);
  return ban !== undefined;
}

export async function createJoinRequest(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  userId: string,
  spaceId: string,
): Promise<JoinRequest> {
  const { row, created } = await deps.db.transaction(async (tx) => {
    const [space] = await tx
      .select()
      .from(spaces)
      .where(and(eq(spaces.id, spaceId), isNull(spaces.deletedAt)))
      .for("update");
    if (!space || space.visibility === "private") throw notFound("Không tìm thấy xóm.");
    if (await isBanned({ db: tx }, spaceId, userId)) throw forbidden("Bạn đã bị cấm khỏi xóm này.");
    if (await getRole({ db: tx }, spaceId, userId)) throw conflict("Bạn đã là thành viên của xóm này.");
    if (space.joinPolicy !== "approval") throw conflict("Xóm này vào được ngay, không cần gửi yêu cầu.");

    const mine = and(eq(joinRequests.spaceId, spaceId), eq(joinRequests.userId, userId));
    const [pending] = await tx
      .select()
      .from(joinRequests)
      .where(and(mine, eq(joinRequests.state, "pending")));
    if (pending) return { row: pending, created: false };

    const now = deps.clock.now();
    const [rejected] = await tx
      .select({ resolvedAt: joinRequests.resolvedAt })
      .from(joinRequests)
      .where(and(mine, eq(joinRequests.state, "rejected")))
      .orderBy(desc(joinRequests.resolvedAt))
      .limit(1);
    const retryAfterMs = rejected?.resolvedAt
      ? joinRequestRetryAfterMs(rejected.resolvedAt.getTime(), now.getTime())
      : 0;
    if (retryAfterMs > 0)
      throw new AppError(
        "rate_limited",
        "Yêu cầu trước không được chấp nhận. Bạn gửi lại được sau 24 giờ kể từ lúc đó.",
        { retryAfterMs },
      );

    const [inserted] = await tx
      .insert(joinRequests)
      .values({ id: deps.ids.uuid(), spaceId, userId, createdAt: now })
      .returning();
    if (!inserted) throw new Error("join request insert failed");
    return { row: inserted, created: true };
  });
  if (created) {
    try {
      await deps.eventBus.publish({
        busEventId: deps.ids.uuid(),
        type: "join.requested",
        v: BUS_EVENT_VERSION,
        t: deps.clock.now().getTime(),
        spaceId,
        data: { joinRequestId: row.id, userId },
      });
    } catch (err) {
      console.error(`[services] join.requested for request ${row.id} was not published`, err);
    }
  }
  return withRequester(deps, row);
}

export async function listJoinRequests(
  deps: { db: Deps["db"]; config: Pick<Deps["config"], "cursorSecret"> },
  actorId: string,
  spaceId: string,
  query: z.output<EndpointMap["listJoinRequests"]["query"]>,
): Promise<{ items: JoinRequest[]; nextCursor: string | null }> {
  const { role } = await requireMember(deps, spaceId, actorId);
  if (!can(role, "space.update")) throw forbidden("Chỉ chủ xóm và quản trị viên xem được yêu cầu tham gia.");
  const after = query.cursor
    ? await decodeCursor(deps.config.cursorSecret, "join_requests", query.cursor)
    : null;
  const rows = await deps.db
    .select({
      request: joinRequests,
      user: users,
      createdAtRaw: sql<string>`${joinRequests.createdAt}::text`,
    })
    .from(joinRequests)
    .innerJoin(users, eq(users.id, joinRequests.userId))
    .where(
      and(
        eq(joinRequests.spaceId, spaceId),
        eq(joinRequests.state, query.state),
        after
          ? sql`(${joinRequests.createdAt}, ${joinRequests.id}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(joinRequests.createdAt), desc(joinRequests.id))
    .limit(query.limit + 1);
  const pageRows = rows.slice(0, query.limit);
  const last = pageRows.at(-1);
  return {
    items: pageRows.map(({ request, user }) => toJoinRequest(request, user)),
    nextCursor:
      rows.length > query.limit && last
        ? await encodeCursor(deps.config.cursorSecret, "join_requests", {
            sortKey: last.createdAtRaw,
            id: last.request.id,
          })
        : null,
  };
}

export async function getMyJoinRequest(
  deps: Pick<Deps, "db">,
  userId: string,
  spaceId: string,
): Promise<JoinRequest> {
  const space = await findSpace(deps, spaceId);
  if (!space || (space.visibility === "private" && !(await getRole(deps, spaceId, userId))))
    throw notFound("Không tìm thấy xóm.");
  const [row] = await deps.db
    .select()
    .from(joinRequests)
    .where(and(eq(joinRequests.spaceId, spaceId), eq(joinRequests.userId, userId)))
    .orderBy(desc(joinRequests.createdAt), desc(joinRequests.id))
    .limit(1);
  if (!row) throw notFound("Bạn chưa gửi yêu cầu tham gia xóm này.");
  return withRequester(deps, row);
}

export async function resolveJoinRequest(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  actorId: string,
  joinRequestId: string,
  { decision }: z.output<typeof ResolveJoinRequestRequest>,
): Promise<JoinRequest> {
  const { row, ended } = await deps.db.transaction(async (tx) => {
    const byId = eq(joinRequests.id, joinRequestId);
    const [found] = await tx.select({ spaceId: joinRequests.spaceId }).from(joinRequests).where(byId);
    if (!found) throw notFound("Không tìm thấy yêu cầu tham gia.");
    const { spaceId } = found;
    await tx.select({ id: spaces.id }).from(spaces).where(eq(spaces.id, spaceId)).for("update");
    const { space, role } = await requireMember({ db: tx }, spaceId, actorId);
    if (!can(role, "space.update"))
      throw forbidden("Chỉ chủ xóm và quản trị viên duyệt được yêu cầu tham gia.");

    const [request] = await tx.select().from(joinRequests).where(byId).for("update");
    if (!request) throw notFound("Không tìm thấy yêu cầu tham gia.");
    if (request.state === decision) return { row: request, ended: false };
    if (request.state !== "pending") throw conflict("Yêu cầu tham gia này đã được xử lý.");

    if (decision === "approved") {
      if (await isBanned({ db: tx }, spaceId, request.userId))
        throw forbidden("Người này đã bị cấm khỏi xóm.");
      if (space.visibility === "private" || space.joinPolicy !== "approval")
        throw conflict("Xóm không còn nhận yêu cầu tham gia.");
      const [total] = await tx
        .select({ value: count() })
        .from(spaceMembers)
        .where(eq(spaceMembers.spaceId, spaceId));
      if ((total?.value ?? 0) >= maxMembersOf(space.templateKey))
        throw new AppError("quota_exceeded", "Xóm đã đủ số thành viên tối đa.");
      await tx
        .insert(spaceMembers)
        .values({ spaceId, userId: request.userId, role: "member" })
        .onConflictDoNothing();
    }
    const [updated] = await tx
      .update(joinRequests)
      .set({ state: decision, resolvedAt: deps.clock.now(), resolvedBy: actorId })
      .where(byId)
      .returning();
    if (!updated) throw new Error("join request update failed");
    return { row: updated, ended: true };
  });
  if (ended) await publishJoinResolved(deps, [row]);
  return withRequester(deps, row);
}

export async function cancelJoinRequest(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  userId: string,
  joinRequestId: string,
): Promise<void> {
  const cancelled = await deps.db.transaction(async (tx) => {
    const mine = and(eq(joinRequests.id, joinRequestId), eq(joinRequests.userId, userId));
    const [request] = await tx.select().from(joinRequests).where(mine).for("update");
    if (!request) throw notFound("Không tìm thấy yêu cầu tham gia.");
    if (request.state === "cancelled") return [];
    if (request.state !== "pending") throw conflict("Yêu cầu tham gia này đã được xử lý.");
    return tx
      .update(joinRequests)
      .set({ state: "cancelled", resolvedAt: deps.clock.now(), resolvedBy: userId })
      .where(mine)
      .returning();
  });
  await publishJoinResolved(deps, cancelled);
}

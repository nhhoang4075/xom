import { schema } from "@xom/db";
import type { EndpointMap, Report } from "@xom/protocol";
import { and, desc, eq, sql } from "drizzle-orm";
import type { z } from "zod";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { forbidden } from "#src/shared/errors.ts";
import { toUserSummary } from "#src/users/profile.ts";
import { requireMember } from "./spaces.ts";

const { reports, users } = schema;

export async function listSpaceReports(
  deps: Pick<Deps, "db" | "config">,
  actorId: string,
  spaceId: string,
  query: z.output<EndpointMap["listSpaceReports"]["query"]>,
): Promise<{ items: Report[]; nextCursor: string | null }> {
  const { role } = await requireMember(deps, spaceId, actorId);
  if (role !== "owner" && role !== "admin") throw forbidden("Chỉ chủ xóm và quản lý được xem báo cáo.");
  const after = query.cursor ? await decodeCursor(deps.config.cursorSecret, "reports", query.cursor) : null;
  const rows = await deps.db
    .select({ report: reports, reporter: users, createdAtRaw: sql<string>`${reports.createdAt}::text` })
    .from(reports)
    .innerJoin(users, eq(users.id, reports.reporterId))
    .where(
      and(
        eq(reports.spaceId, spaceId),
        query.state ? eq(reports.state, query.state) : undefined,
        after
          ? sql`(${reports.createdAt}, ${reports.id}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(reports.createdAt), desc(reports.id))
    .limit(query.limit + 1);
  const pageRows = rows.slice(0, query.limit);
  const last = pageRows.at(-1);
  return {
    items: pageRows.map(({ report, reporter }) => ({
      reportId: report.id,
      targetKind: report.targetKind,
      targetId: report.targetId,
      spaceId: report.spaceId,
      reason: report.reason,
      note: report.note,
      reporter: toUserSummary(reporter),
      state: report.state,
      createdAt: report.createdAt.toISOString(),
      resolvedAt: report.resolvedAt?.toISOString() ?? null,
    })),
    nextCursor:
      rows.length > query.limit && last
        ? await encodeCursor(deps.config.cursorSecret, "reports", {
            sortKey: last.createdAtRaw,
            id: last.report.id,
          })
        : null,
  };
}

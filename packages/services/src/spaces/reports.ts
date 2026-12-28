import { can } from "@xom/core/rules";
import { reportHidesFile } from "@xom/core/rules/files";
import { schema } from "@xom/db";
import type { CreateReportRequest, EndpointMap, Report, ResolveReportRequest } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, forbidden, notFound } from "#src/shared/errors.ts";
import {
  findReportTargetSpace,
  loadReportPreviews,
  type ReportTargetRef,
  removeReportTarget,
} from "#src/spaces/report-targets.ts";
import { getRole, requireMember } from "#src/spaces/spaces.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { files, reports, users } = schema;

type ReportRow = typeof reports.$inferSelect;

async function toReports(deps: Pick<Deps, "db">, rows: readonly ReportRow[]): Promise<Report[]> {
  if (!rows.length) return [];
  const [previews, reporters] = await Promise.all([
    loadReportPreviews(deps, rows),
    deps.db
      .select()
      .from(users)
      .where(inArray(users.id, [...new Set(rows.map((row) => row.reporterId))])),
  ]);
  const reporterOf = new Map(reporters.map((user) => [user.id, toUserSummary(user)]));
  return rows.flatMap((row) => {
    const reporter = reporterOf.get(row.reporterId);
    if (!reporter) return [];
    return {
      reportId: row.id,
      targetKind: row.targetKind,
      targetId: row.targetId,
      spaceId: row.spaceId,
      reason: row.reason,
      note: row.note,
      targetPreview: previews.get(row.targetId) ?? null,
      reporter,
      state: row.state,
      createdAt: row.createdAt.toISOString(),
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
    };
  });
}

async function toReport(deps: Pick<Deps, "db">, row: ReportRow): Promise<Report> {
  const [report] = await toReports(deps, [row]);
  if (!report) throw notFound("Không tìm thấy báo cáo.");
  return report;
}

const openReportsOf = ({ targetKind, targetId }: ReportTargetRef) =>
  and(eq(reports.targetKind, targetKind), eq(reports.targetId, targetId), eq(reports.state, "open"));

export async function createReport(
  deps: Pick<Deps, "db" | "clock" | "ids">,
  reporterId: string,
  input: z.output<typeof CreateReportRequest>,
): Promise<Report> {
  const spaceId = await findReportTargetSpace(deps, reporterId, input);
  const row = await deps.db.transaction(async (tx) => {
    const now = deps.clock.now();
    const isFile = input.targetKind === "file";
    if (isFile)
      await tx.select({ id: files.id }).from(files).where(eq(files.id, input.targetId)).for("update");
    const [inserted] = await tx
      .insert(reports)
      .values({ ...input, id: deps.ids.uuid(), reporterId, spaceId, createdAt: now })
      .onConflictDoNothing()
      .returning();
    if (!inserted) throw conflict("Bạn đã báo cáo nội dung này rồi.");
    if (isFile && spaceId) {
      const role = await getRole({ db: tx }, spaceId, reporterId);
      const [open] = await tx.select({ value: count() }).from(reports).where(openReportsOf(input));
      if (role && reportHidesFile(open?.value ?? 0, role))
        await tx
          .update(files)
          .set({ hiddenAt: now, updatedAt: now })
          .where(and(eq(files.id, input.targetId), isNull(files.hiddenAt)));
    }
    return inserted;
  });
  return toReport(deps, row);
}

export async function listSpaceReports(
  deps: { db: Deps["db"]; config: Pick<Deps["config"], "cursorSecret"> },
  actorId: string,
  spaceId: string,
  query: z.output<EndpointMap["listSpaceReports"]["query"]>,
): Promise<{ items: Report[]; nextCursor: string | null }> {
  const { role } = await requireMember(deps, spaceId, actorId);
  if (!can(role, "space.update")) throw forbidden("Chỉ chủ xóm và quản trị viên xem được báo cáo.");
  const after = query.cursor ? await decodeCursor(deps.config.cursorSecret, "reports", query.cursor) : null;
  const rows = await deps.db
    .select({ report: reports, createdAtRaw: sql<string>`${reports.createdAt}::text` })
    .from(reports)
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
    items: await toReports(
      deps,
      pageRows.map((row) => row.report),
    ),
    nextCursor:
      rows.length > query.limit && last
        ? await encodeCursor(deps.config.cursorSecret, "reports", {
            sortKey: last.createdAtRaw,
            id: last.report.id,
          })
        : null,
  };
}

export async function resolveReport(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus" | "objectStore">,
  actorId: string,
  reportId: string,
  { state, removeTarget }: z.output<typeof ResolveReportRequest>,
): Promise<Report> {
  const byId = eq(reports.id, reportId);
  const [report] = await deps.db.select().from(reports).where(byId);
  const role = report?.spaceId ? await getRole(deps, report.spaceId, actorId) : null;
  if (!report || !role) throw notFound("Không tìm thấy báo cáo.");
  if (!can(role, "space.update")) throw forbidden("Chỉ chủ xóm và quản trị viên xử lý được báo cáo.");
  if (removeTarget && state !== "resolved")
    throw new AppError("validation_failed", "Báo cáo bị bỏ qua thì không gỡ nội dung.");

  const events: BusEvent[] = [];
  const saved = await deps.db.transaction(async (tx) => {
    const open = await tx
      .select({ id: reports.id })
      .from(reports)
      .where(openReportsOf(report))
      .orderBy(asc(reports.id))
      .for("update");
    if (open.some((row) => row.id === reportId)) {
      const eventBus = {
        subscribe: deps.eventBus.subscribe.bind(deps.eventBus),
        publish: async (event: BusEvent) => void events.push(event),
      };
      if (removeTarget) await removeReportTarget({ ...deps, db: tx, eventBus }, actorId, report);
      const now = deps.clock.now();
      if (report.targetKind === "file")
        await tx.update(files).set({ hiddenAt: null, updatedAt: now }).where(eq(files.id, report.targetId));
      await tx
        .update(reports)
        .set({ state, resolvedBy: actorId, resolvedAt: now })
        .where(openReportsOf(report));
    }
    const [row] = await tx.select().from(reports).where(byId);
    return row;
  });
  if (!saved) throw notFound("Không tìm thấy báo cáo.");
  if (saved.state !== state) throw conflict("Báo cáo này đã được xử lý.");
  for (const event of events) {
    try {
      await deps.eventBus.publish(event);
    } catch (err) {
      console.error(`[services] ${event.type} after report ${reportId} was not published`, err);
    }
  }
  return toReport(deps, saved);
}

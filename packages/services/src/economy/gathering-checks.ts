import type { Logger } from "@xom/core/ports/logger";
import { GATHERING_DEFAULTS } from "@xom/core/rules";
import { schema } from "@xom/db";
import { and, asc, eq, isNotNull, isNull, lte, sql } from "drizzle-orm";
import { closeEndedGatherings } from "#src/economy/gathering-rewards.ts";
import { GATHERING_CHECK_WINDOW_MS, type RewardEngineDeps } from "#src/economy/reward-engine.ts";

const { gatheringChecks, zoneVisits } = schema;
const RETRY_DELAY_MS = 5_000;
const MAX_RETRY_DELAY_MS = 5 * 60_000;
const MAX_RETRY_DOUBLINGS = Math.ceil(Math.log2(MAX_RETRY_DELAY_MS / RETRY_DELAY_MS));
const WORLD_FLUSH_GRACE_MS = 1000;

export class GatheringCheckRetryError extends AggregateError {
  constructor(error: unknown, retryError: unknown) {
    super([error, retryError], "Could not persist gathering check retry");
  }
}

export function gatheringCheckRetryDelayMs(attempts: number): number {
  return Math.min(MAX_RETRY_DELAY_MS, RETRY_DELAY_MS * 2 ** attempts);
}

export function gatheringCheckDueAt(leftAt: number): number {
  return leftAt + GATHERING_DEFAULTS.dipToleranceMs + WORLD_FLUSH_GRACE_MS + 1;
}

export async function recordGatheringCheck(
  { db }: Pick<RewardEngineDeps, "db">,
  zoneVisitId: string,
  leftAt: number,
): Promise<void> {
  await db
    .insert(gatheringChecks)
    .values({
      zoneVisitId,
      dueAt: new Date(gatheringCheckDueAt(leftAt)),
    })
    .onConflictDoNothing({ target: gatheringChecks.zoneVisitId });
}

export async function runGatheringCheck(deps: RewardEngineDeps & { logger: Logger }, zoneVisitId: string) {
  const startedAt = deps.clock.now();
  const pending = and(eq(gatheringChecks.zoneVisitId, zoneVisitId), isNull(gatheringChecks.completedAt));
  const due = and(pending, lte(gatheringChecks.dueAt, startedAt));
  let expiresAtMs: number | undefined;
  try {
    const [visit] = await deps.db
      .select({ zoneId: zoneVisits.zoneId, spaceId: zoneVisits.spaceId, leftAt: zoneVisits.leftAt })
      .from(gatheringChecks)
      .innerJoin(zoneVisits, eq(zoneVisits.id, gatheringChecks.zoneVisitId))
      .where(and(due, isNotNull(zoneVisits.leftAt)));
    if (!visit?.leftAt) return [];

    const sourceAtMs = visit.leftAt.getTime();
    expiresAtMs = sourceAtMs + GATHERING_CHECK_WINDOW_MS;
    let closureError: unknown;
    if (deps.clock.now().getTime() < expiresAtMs) {
      try {
        const { closed, expired } = await closeEndedGatherings(deps, {
          spaceId: visit.spaceId,
          zoneId: visit.zoneId,
          sourceAtMs,
          expiresAtMs,
        });
        const completedAt = deps.clock.now();
        if (!expired && completedAt.getTime() < expiresAtMs) {
          await deps.db.update(gatheringChecks).set({ completedAt }).where(pending);
          return closed;
        }
      } catch (error) {
        if (deps.clock.now().getTime() < expiresAtMs) throw error;
        closureError = error;
      }
    }

    const [abandoned] = await deps.db
      .update(gatheringChecks)
      .set({ completedAt: deps.clock.now() })
      .where(pending)
      .returning({ zoneVisitId: gatheringChecks.zoneVisitId });
    if (abandoned)
      deps.logger.warn("Gathering check abandoned after its deadline", {
        zoneVisitId,
        expiresAt: new Date(expiresAtMs),
        error: closureError,
      });
    return [];
  } catch (error) {
    const failedAt = deps.clock.now();
    const delay = sql`least(${MAX_RETRY_DELAY_MS}::integer, ${RETRY_DELAY_MS}::integer *
      (1 << least(${gatheringChecks.attempts}, ${MAX_RETRY_DOUBLINGS}::integer)))`;
    const retryAt = sql`${failedAt.toISOString()}::timestamptz + ${delay} * interval '1 millisecond'`;
    const retryBeforeDeadline =
      expiresAtMs !== undefined && failedAt.getTime() < expiresAtMs
        ? sql`least(${retryAt}, ${new Date(expiresAtMs).toISOString()}::timestamptz)`
        : retryAt;
    try {
      await deps.db
        .update(gatheringChecks)
        .set({ dueAt: retryBeforeDeadline, attempts: sql`${gatheringChecks.attempts} + 1` })
        .where(due);
    } catch (retryError) {
      throw new GatheringCheckRetryError(error, retryError);
    }
    throw error;
  }
}

export async function dueGatheringChecks({ db, clock }: Pick<RewardEngineDeps, "db" | "clock">) {
  const rows = await db
    .select({ zoneVisitId: gatheringChecks.zoneVisitId })
    .from(gatheringChecks)
    .where(and(isNull(gatheringChecks.completedAt), lte(gatheringChecks.dueAt, clock.now())))
    .orderBy(asc(gatheringChecks.dueAt))
    .limit(25);
  return rows.map(({ zoneVisitId }) => zoneVisitId);
}

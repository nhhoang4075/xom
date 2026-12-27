import { type DbOrTx, schema } from "@xom/db";
import { BUS_EVENT_VERSION, type JoinResolvedEvent } from "@xom/protocol/bus";
import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import type { Deps } from "#src/shared/deps.ts";

const { joinRequests } = schema;

export type JoinRequestRow = typeof joinRequests.$inferSelect;
type EndedState = z.output<typeof JoinResolvedEvent>["data"]["state"];

export async function cancelPendingJoinRequests(
  deps: { db: DbOrTx; clock: Deps["clock"] },
  spaceId: string,
  userId?: string,
): Promise<JoinRequestRow[]> {
  return deps.db
    .update(joinRequests)
    .set({ state: "cancelled", resolvedAt: deps.clock.now(), resolvedBy: null })
    .where(
      and(
        eq(joinRequests.spaceId, spaceId),
        eq(joinRequests.state, "pending"),
        userId === undefined ? undefined : eq(joinRequests.userId, userId),
      ),
    )
    .returning();
}

export async function publishJoinResolved(
  deps: Pick<Deps, "eventBus" | "ids" | "clock">,
  rows: readonly JoinRequestRow[],
): Promise<void> {
  for (const row of rows) {
    try {
      await deps.eventBus.publish({
        busEventId: deps.ids.uuid(),
        type: "join.resolved",
        v: BUS_EVENT_VERSION,
        t: deps.clock.now().getTime(),
        spaceId: row.spaceId,
        data: {
          joinRequestId: row.id,
          userId: row.userId,
          state: row.state as EndedState,
          resolvedBy: row.resolvedBy,
        },
      });
    } catch (err) {
      console.error(`[services] join.resolved for request ${row.id} was not published`, err);
    }
  }
}

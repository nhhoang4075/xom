import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { zoneVisits } = schema;

type Writer = Pick<Deps["db"], "insert" | "select" | "update">;

/** TODO(spec/06): the spec says "the spaces this world is responsible for"; one world process serves every space today, so all open visits are closed. Revisit when worlds are split per space. */
export async function closeStaleZoneVisits(deps: Pick<Deps, "db">): Promise<number> {
  const rows = await deps.db
    .update(zoneVisits)
    .set({
      leftAt: sql`GREATEST(${zoneVisits.enteredAt}, ${zoneVisits.lastSeenAt})`,
      leftBusPending: true,
    })
    .where(isNull(zoneVisits.leftAt))
    .returning({ id: zoneVisits.id });
  return rows.length;
}

export async function openZoneVisit(
  db: Writer,
  v: { id: string; spaceId: string; zoneId: string; userId: string; at: Date },
): Promise<void> {
  const [existing] = await db.select({ id: zoneVisits.id }).from(zoneVisits).where(eq(zoneVisits.id, v.id));
  if (existing) return;
  await db
    .update(zoneVisits)
    .set({
      leftAt: sql`GREATEST(${zoneVisits.enteredAt}, ${v.at.toISOString()}::timestamptz)`,
      leftBusPending: true,
    })
    .where(
      and(eq(zoneVisits.userId, v.userId), eq(zoneVisits.spaceId, v.spaceId), isNull(zoneVisits.leftAt)),
    );
  await db.insert(zoneVisits).values({
    id: v.id,
    spaceId: v.spaceId,
    zoneId: v.zoneId,
    userId: v.userId,
    enteredAt: v.at,
    lastSeenAt: v.at,
  });
}

export async function touchOpenZoneVisits(
  deps: Pick<Deps, "db">,
  v: { spaceIds: readonly string[]; at: Date },
): Promise<number> {
  if (v.spaceIds.length === 0) return 0;
  const rows = await deps.db
    .update(zoneVisits)
    .set({ lastSeenAt: sql`GREATEST(${zoneVisits.lastSeenAt}, ${v.at.toISOString()}::timestamptz)` })
    .where(and(inArray(zoneVisits.spaceId, [...v.spaceIds]), isNull(zoneVisits.leftAt)))
    .returning({ id: zoneVisits.id });
  return rows.length;
}

export async function closeZoneVisit(
  db: Writer,
  v: { id: string; spaceId: string; zoneId: string; userId: string; at: Date },
): Promise<void> {
  await db
    .update(zoneVisits)
    .set({
      leftAt: sql`GREATEST(${zoneVisits.enteredAt}, ${v.at.toISOString()}::timestamptz)`,
      leftBusPending: true,
    })
    .where(
      and(
        eq(zoneVisits.id, v.id),
        eq(zoneVisits.userId, v.userId),
        eq(zoneVisits.spaceId, v.spaceId),
        eq(zoneVisits.zoneId, v.zoneId),
        isNull(zoneVisits.leftAt),
      ),
    );
}

export async function listPendingZoneLeftEvents(
  deps: Pick<Deps, "db">,
  limit: number,
): Promise<Extract<BusEvent, { type: "zone.left" }>[]> {
  const visits = await deps.db
    .select({
      id: zoneVisits.id,
      spaceId: zoneVisits.spaceId,
      zoneId: zoneVisits.zoneId,
      userId: zoneVisits.userId,
      enteredAt: zoneVisits.enteredAt,
      leftAt: zoneVisits.leftAt,
    })
    .from(zoneVisits)
    .where(sql`${zoneVisits.leftBusPending}`)
    .orderBy(zoneVisits.leftAt, zoneVisits.id)
    .limit(limit);

  return visits.flatMap((visit) => {
    if (!visit.leftAt) return [];
    const leftAt = visit.leftAt.getTime();
    return [
      {
        busEventId: visit.id,
        type: "zone.left",
        v: 1,
        t: leftAt,
        spaceId: visit.spaceId,
        data: {
          zoneVisitId: visit.id,
          zoneId: visit.zoneId,
          userId: visit.userId,
          enteredAt: visit.enteredAt.getTime(),
          leftAt,
        },
      },
    ];
  });
}

export async function markZoneLeftEventsPublished(
  deps: Pick<Deps, "db">,
  zoneVisitIds: readonly string[],
): Promise<void> {
  if (zoneVisitIds.length === 0) return;
  await deps.db.update(zoneVisits).set({ leftBusPending: false }).where(inArray(zoneVisits.id, zoneVisitIds));
}

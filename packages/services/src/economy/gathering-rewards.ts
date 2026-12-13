import {
  detectGatherings,
  GATHERING_DEFAULTS,
  REWARD_RULES,
  rewardIdempotencyKey,
  type ZoneVisitInput,
} from "@xom/core/rules";
import { schema } from "@xom/db";
import { and, desc, eq, gt, gte, isNotNull, isNull, lt, lte, ne, or } from "drizzle-orm";
import { rewardGatheringContributions } from "#src/economy/collab-rewards.ts";
import {
  applyCappedReward,
  GATHERING_CHECK_WINDOW_MS,
  type RewardEngineDeps,
} from "#src/economy/reward-engine.ts";

const { gatheringMembers, gatherings, spaceMembers, zones, zoneVisits } = schema;
const gatheringCoins = REWARD_RULES.gathering.coins ?? 0;

function peakMembers(visits: readonly ZoneVisitInput[], startedAt: number, endedAt: number): number {
  const points: { t: number; userId: string; delta: number }[] = [];
  for (const visit of visits) {
    const start = Math.max(visit.enteredAt, startedAt);
    const end = Math.min(visit.leftAt ?? endedAt, endedAt);
    if (start >= end) continue;
    points.push({ t: start, userId: visit.userId, delta: 1 }, { t: end, userId: visit.userId, delta: -1 });
  }
  points.sort((a, b) => a.t - b.t || a.delta - b.delta);
  const present = new Map<string, number>();
  let peak = GATHERING_DEFAULTS.minPeople;
  for (const { userId, delta } of points) {
    const count = (present.get(userId) ?? 0) + delta;
    if (count === 0) present.delete(userId);
    else present.set(userId, count);
    peak = Math.max(peak, present.size);
  }
  return peak;
}

export interface ClosedGathering {
  gatheringId: string;
  spaceId: string;
  zoneId: string;
  startedAt: number;
  endedAt: number;
  rewardedUserIds: string[];
}

export async function closeEndedGatherings(
  deps: RewardEngineDeps,
  input: { spaceId: string; zoneId: string; sourceAtMs?: number; nowMs?: number; expiresAtMs?: number },
): Promise<{ closed: ClosedGathering[]; hasOngoing: boolean; expired?: true }> {
  const { spaceId, zoneId, sourceAtMs } = input;
  const checkExpired = () =>
    input.expiresAtMs !== undefined && deps.clock.now().getTime() >= input.expiresAtMs;
  const nowMs = input.nowMs ?? deps.clock.now().getTime();
  const { saved, hasOngoing } = await deps.db.transaction(async (tx) => {
    const [zone] = await tx
      .select({ id: zones.id })
      .from(zones)
      .where(and(eq(zones.id, zoneId), eq(zones.spaceId, spaceId)))
      .for("no key update");
    const saved: { row: typeof gatherings.$inferSelect; memberIds: string[]; created: boolean }[] = [];
    if (!zone) return { saved, hasOngoing: false };

    const [previous] =
      sourceAtMs === undefined
        ? []
        : await tx
            .select({ endedAt: gatherings.endedAt })
            .from(gatherings)
            .where(and(eq(gatherings.zoneId, zoneId), lt(gatherings.endedAt, new Date(sourceAtMs))))
            .orderBy(desc(gatherings.endedAt))
            .limit(1);
    const since = previous?.endedAt;
    const persisted = await tx
      .select()
      .from(gatherings)
      .where(
        and(
          eq(gatherings.zoneId, zoneId),
          isNotNull(gatherings.endedAt),
          sourceAtMs === undefined
            ? undefined
            : and(
                lte(gatherings.startedAt, new Date(sourceAtMs)),
                gte(gatherings.endedAt, new Date(sourceAtMs)),
              ),
        ),
      );
    for (const row of persisted) {
      const members = await tx
        .select({ userId: gatheringMembers.userId })
        .from(gatheringMembers)
        .where(eq(gatheringMembers.gatheringId, row.id));
      saved.push({ row, memberIds: members.map((member) => member.userId), created: false });
    }
    const visitRows = await tx
      .select({
        userId: zoneVisits.userId,
        zoneId: zoneVisits.zoneId,
        enteredAt: zoneVisits.enteredAt,
        leftAt: zoneVisits.leftAt,
      })
      .from(zoneVisits)
      .innerJoin(
        spaceMembers,
        and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, zoneVisits.userId)),
      )
      .where(
        and(
          eq(zoneVisits.spaceId, spaceId),
          eq(zoneVisits.zoneId, zoneId),
          ne(spaceMembers.role, "guest"),
          lte(zoneVisits.enteredAt, new Date(nowMs)),
          since ? or(isNull(zoneVisits.leftAt), gt(zoneVisits.leftAt, since)) : undefined,
        ),
      );
    const visits: ZoneVisitInput[] = visitRows.map((visit) => ({
      userId: visit.userId,
      zoneId,
      enteredAt: Math.max(visit.enteredAt.getTime(), since?.getTime() ?? 0),
      leftAt: visit.leftAt ? Math.min(visit.leftAt.getTime(), nowMs) : null,
    }));

    const detected = detectGatherings(visits, nowMs);
    for (const gathering of detected) {
      if (gathering.ongoing) continue;
      if (sourceAtMs !== undefined && (sourceAtMs < gathering.startedAt || sourceAtMs > gathering.endedAt))
        continue;
      const startedAt = new Date(gathering.startedAt);
      const endedAt = new Date(gathering.endedAt);
      const [existing] = await tx
        .select()
        .from(gatherings)
        .where(
          and(
            eq(gatherings.zoneId, zoneId),
            lt(gatherings.startedAt, endedAt),
            gt(gatherings.endedAt, startedAt),
          ),
        )
        .limit(1);
      if (existing) {
        if (!saved.some(({ row }) => row.id === existing.id)) {
          const members = await tx
            .select({ userId: gatheringMembers.userId })
            .from(gatheringMembers)
            .where(eq(gatheringMembers.gatheringId, existing.id));
          saved.push({ row: existing, memberIds: members.map((member) => member.userId), created: false });
        }
        continue;
      }

      if (checkExpired()) continue;
      const [row] = await tx
        .insert(gatherings)
        .values({
          id: deps.ids.uuid(),
          spaceId,
          zoneId,
          startedAt,
          endedAt,
          peakMembers: peakMembers(visits, gathering.startedAt, gathering.endedAt),
        })
        .returning();
      if (!row) throw new Error("Gathering insert returned no row");
      const memberIds = gathering.members.map((member) => member.userId);
      if (memberIds.length > 0) {
        await tx.insert(gatheringMembers).values(
          gathering.members.map((member) => {
            const overlaps = visits.filter(
              (visit) =>
                visit.userId === member.userId &&
                visit.enteredAt < gathering.endedAt &&
                (visit.leftAt ?? gathering.endedAt) > gathering.startedAt,
            );
            return {
              gatheringId: row.id,
              userId: member.userId,
              joinedAt: new Date(
                Math.max(gathering.startedAt, Math.min(...overlaps.map((v) => v.enteredAt))),
              ),
              leftAt: new Date(
                Math.min(gathering.endedAt, Math.max(...overlaps.map((v) => v.leftAt ?? gathering.endedAt))),
              ),
              presentSeconds: Math.floor(member.presentMs / 1000),
            };
          }),
        );
      }
      saved.push({ row, memberIds, created: true });
    }
    return { saved, hasOngoing: detected.some((gathering) => gathering.ongoing) };
  });

  const closed: ClosedGathering[] = [];
  let expired = saved.length === 0 && checkExpired();
  for (const { row, memberIds, created } of saved) {
    if (!row.endedAt) continue;
    const gathering = {
      gatheringId: row.id,
      spaceId,
      zoneId,
      startedAt: row.startedAt.getTime(),
      endedAt: row.endedAt.getTime(),
    };
    const expiresAtMs = Math.min(
      input.expiresAtMs ?? Infinity,
      gathering.endedAt + GATHERING_CHECK_WINDOW_MS,
    );
    if (deps.clock.now().getTime() < expiresAtMs) {
      await deps.eventBus.publish(
        {
          busEventId: row.id,
          type: "gathering.ended",
          v: 1,
          t: row.createdAt.getTime(),
          spaceId,
          data: {
            gatheringId: row.id,
            zoneId,
            memberIds: memberIds.toSorted(),
            startedAt: gathering.startedAt,
            endedAt: gathering.endedAt,
          },
        },
        { deduplicate: true },
      );
    }
    const rewardedUserIds: string[] = [];
    for (const userId of memberIds) {
      const result = await applyCappedReward(deps, {
        userId,
        spaceId,
        reason: "gathering",
        amount: gatheringCoins,
        idempotencyKey: rewardIdempotencyKey("gathering", row.id, userId),
        sourceBusEventId: row.id,
        atMs: gathering.endedAt,
        expiresAtMs,
        refKind: "gathering",
        refId: row.id,
      });
      if (result.expired) expired = true;
      if (result.cappedCoins > 0 && !result.replayed) rewardedUserIds.push(userId);
    }
    if ((await rewardGatheringContributions(deps, gathering, expiresAtMs)) === "expired") {
      expired = true;
    }
    if (created || rewardedUserIds.length > 0) closed.push({ ...gathering, rewardedUserIds });
  }
  return { closed, hasOngoing, ...(expired ? { expired: true } : {}) };
}

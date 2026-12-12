import {
  type FocusEndReason,
  type FocusRhythmSegment,
  focusWorkSeconds,
  type Rhythm,
} from "@xom/core/rules/focus";
import type { SimFact } from "@xom/core/sim";
import { schema } from "@xom/db";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { focusSessions, users } = schema;

type Writer = Pick<Deps["db"], "insert" | "select" | "update">;
type FocusSession = typeof focusSessions.$inferSelect;

export interface ClosedFocusSession {
  spaceId: string;
  fact: Extract<SimFact, { kind: "focus_ended" }>;
}

async function closeRecoveredFocusSession(
  db: Writer,
  row: FocusSession,
  cutoff: number,
  reason: FocusEndReason,
): Promise<ClosedFocusSession> {
  const startedAt = row.startedAt.getTime();
  const endedAt = Math.max(startedAt, cutoff);
  const segments = row.rhythmSegments ?? [{ rhythm: row.rhythm, anchorAt: startedAt, startedAt }];
  const focusedSeconds = focusWorkSeconds(segments, endedAt);
  await closeFocusSession(db, { id: row.id, endedAt: new Date(endedAt), endReason: reason, focusedSeconds });
  return {
    spaceId: row.spaceId,
    fact: {
      kind: "focus_ended",
      focusSessionId: row.id,
      userId: row.userId,
      rhythm: row.rhythm,
      startedAt,
      endedAt,
      reason,
      focusedSeconds,
      focusedMinutes: Math.floor(focusedSeconds / 60),
    },
  };
}

export async function closeStaleFocusSessions(deps: Pick<Deps, "db">): Promise<ClosedFocusSession[]> {
  return deps.db.transaction(async (tx) => {
    const rows = await tx.select().from(focusSessions).where(isNull(focusSessions.endedAt)).for("update");
    const closed: ClosedFocusSession[] = [];
    for (const row of rows) {
      closed.push(
        await closeRecoveredFocusSession(
          tx,
          row,
          (row.lastSeenAt ?? row.updatedAt).getTime(),
          "disconnected",
        ),
      );
    }
    return closed;
  });
}

export async function listPendingFocusEndEvents(deps: Pick<Deps, "db">): Promise<ClosedFocusSession[]> {
  const rows = await deps.db
    .select()
    .from(focusSessions)
    .where(eq(focusSessions.endedBusPending, true))
    .orderBy(focusSessions.endedAt, focusSessions.id);
  return rows.flatMap((row) => {
    if (!row.endedAt || !row.endReason) return [];
    const focusedSeconds = row.focusedSeconds ?? 0;
    return [
      {
        spaceId: row.spaceId,
        fact: {
          kind: "focus_ended" as const,
          focusSessionId: row.id,
          userId: row.userId,
          rhythm: row.rhythm,
          startedAt: row.startedAt.getTime(),
          endedAt: row.endedAt.getTime(),
          reason: row.endReason,
          focusedSeconds,
          focusedMinutes: Math.floor(focusedSeconds / 60),
        },
      },
    ];
  });
}

export async function markFocusEndEventPublished(
  deps: Pick<Deps, "db">,
  focusSessionId: string,
): Promise<void> {
  await deps.db
    .update(focusSessions)
    .set({ endedBusPending: false })
    .where(and(eq(focusSessions.id, focusSessionId), eq(focusSessions.endedBusPending, true)));
}

export async function touchOpenFocusSessions(
  deps: Pick<Deps, "db">,
  value: { sessionIds: readonly string[]; at: Date },
): Promise<number> {
  if (value.sessionIds.length === 0) return 0;
  const rows = await deps.db
    .update(focusSessions)
    .set({ lastSeenAt: sql`GREATEST(${focusSessions.lastSeenAt}, ${value.at.toISOString()}::timestamptz)` })
    .where(and(inArray(focusSessions.id, [...value.sessionIds]), isNull(focusSessions.endedAt)))
    .returning({ id: focusSessions.id });
  return rows.length;
}

export async function openFocusSession(
  db: Writer,
  v: {
    id: string;
    userId: string;
    spaceId: string;
    zoneId: string | null;
    rhythm: Rhythm;
    rhythmAnchorAt: number;
    startedAt: Date;
  },
): Promise<{ opened: boolean; replaced: ClosedFocusSession | null }> {
  await db.select({ id: users.id }).from(users).where(eq(users.id, v.userId)).for("no key update");
  const [alreadyWritten] = await db
    .select({ id: focusSessions.id })
    .from(focusSessions)
    .where(eq(focusSessions.id, v.id));
  if (alreadyWritten) return { opened: false, replaced: null };
  const [current] = await db
    .select()
    .from(focusSessions)
    .where(and(eq(focusSessions.userId, v.userId), isNull(focusSessions.endedAt)))
    .for("update");
  const replaced = current
    ? await closeRecoveredFocusSession(db, current, v.startedAt.getTime(), "replaced")
    : null;
  await db.insert(focusSessions).values({
    id: v.id,
    userId: v.userId,
    spaceId: v.spaceId,
    zoneId: v.zoneId,
    rhythm: v.rhythm,
    rhythmSegments: [{ rhythm: v.rhythm, anchorAt: v.rhythmAnchorAt, startedAt: v.startedAt.getTime() }],
    startedAt: v.startedAt,
    lastSeenAt: v.startedAt,
    lastConfirmedAt: v.startedAt,
    createdAt: v.startedAt,
    updatedAt: v.startedAt,
  });
  return { opened: true, replaced };
}

export async function updateFocusRhythm(
  db: Writer,
  v: {
    id: string;
    spaceId: string;
    zoneId: string | null;
    rhythm: Rhythm;
    rhythmSegments: readonly FocusRhythmSegment[];
    at: Date;
  },
): Promise<void> {
  await db
    .update(focusSessions)
    .set({
      spaceId: v.spaceId,
      zoneId: v.zoneId,
      rhythm: v.rhythm,
      rhythmSegments: v.rhythmSegments,
      updatedAt: v.at,
    })
    .where(and(eq(focusSessions.id, v.id), isNull(focusSessions.endedAt)));
}

export async function confirmFocusSession(
  db: Writer,
  v: { id: string; lastConfirmedAt: Date },
): Promise<void> {
  const iso = v.lastConfirmedAt.toISOString();
  await db
    .update(focusSessions)
    .set({
      lastConfirmedAt: sql`GREATEST(${focusSessions.lastConfirmedAt}, ${iso}::timestamptz)`,
      updatedAt: v.lastConfirmedAt,
    })
    .where(and(eq(focusSessions.id, v.id), isNull(focusSessions.endedAt)));
}

export async function closeFocusSession(
  db: Writer,
  v: { id: string; endedAt: Date; endReason: FocusEndReason; focusedSeconds: number },
): Promise<boolean> {
  const iso = v.endedAt.toISOString();
  const rows = await db
    .update(focusSessions)
    .set({
      endedAt: sql`GREATEST(${focusSessions.startedAt}, ${iso}::timestamptz)`,
      endedBusPending: true,
      endReason: v.endReason,
      focusedSeconds: Math.max(0, Math.floor(v.focusedSeconds)),
      updatedAt: v.endedAt,
    })
    .where(and(eq(focusSessions.id, v.id), isNull(focusSessions.endedAt)))
    .returning({ id: focusSessions.id });
  return rows.length > 0;
}

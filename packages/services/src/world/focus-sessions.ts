import type { FocusEndReason, Rhythm } from "@xom/core/rules/focus";
import { schema } from "@xom/db";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { focusSessions } = schema;

type Writer = Pick<Deps["db"], "insert" | "update">;

export type StaleFocusSession = {
  id: string;
  userId: string;
  spaceId: string;
  rhythm: Rhythm;
  startedAt: Date;
  endedAt: Date;
  focusedSeconds: number;
};

export async function closeStaleFocusSessions(deps: Pick<Deps, "db">): Promise<StaleFocusSession[]> {
  const elapsedSeconds = sql`GREATEST(0, EXTRACT(EPOCH FROM GREATEST(${focusSessions.updatedAt}, ${focusSessions.startedAt}) - ${focusSessions.startedAt}))`;
  const focusedSeconds = sql`CASE
    WHEN ${focusSessions.rhythm} = '25_5' THEN FLOOR(${elapsedSeconds} / 1800) * 1500 + LEAST(1500, MOD(${elapsedSeconds}, 1800))
    WHEN ${focusSessions.rhythm} = '50_10' THEN FLOOR(${elapsedSeconds} / 3600) * 3000 + LEAST(3000, MOD(${elapsedSeconds}, 3600))
    ELSE ${elapsedSeconds}
  END`;
  const rows = await deps.db
    .update(focusSessions)
    .set({
      endedAt: sql`GREATEST(${focusSessions.startedAt}, ${focusSessions.updatedAt})`,
      endReason: "disconnected",
      focusedSeconds: sql`GREATEST(0, FLOOR(${focusedSeconds}))::integer`,
    })
    .where(isNull(focusSessions.endedAt))
    .returning({
      id: focusSessions.id,
      userId: focusSessions.userId,
      spaceId: focusSessions.spaceId,
      rhythm: focusSessions.rhythm,
      startedAt: focusSessions.startedAt,
      endedAt: focusSessions.endedAt,
      focusedSeconds: focusSessions.focusedSeconds,
    });
  return rows
    .filter((row) => row.endedAt !== null && row.focusedSeconds !== null)
    .map((row) => ({
      ...row,
      rhythm: row.rhythm as Rhythm,
      endedAt: row.endedAt as Date,
      focusedSeconds: row.focusedSeconds as number,
    }));
}

export async function touchOpenFocusSessions(
  deps: Pick<Deps, "db">,
  value: { userIds: readonly string[]; at: Date },
): Promise<number> {
  if (value.userIds.length === 0) return 0;
  const rows = await deps.db
    .update(focusSessions)
    .set({ updatedAt: sql`GREATEST(${focusSessions.updatedAt}, ${value.at.toISOString()}::timestamptz)` })
    .where(and(inArray(focusSessions.userId, [...value.userIds]), isNull(focusSessions.endedAt)))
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
    startedAt: Date;
  },
): Promise<void> {
  const iso = v.startedAt.toISOString();
  const elapsedSeconds = sql`GREATEST(0, EXTRACT(EPOCH FROM GREATEST(${focusSessions.startedAt}, ${iso}::timestamptz) - ${focusSessions.startedAt}))`;
  const focusedSeconds = sql`CASE
    WHEN ${focusSessions.rhythm} = '25_5' THEN FLOOR(${elapsedSeconds} / 1800) * 1500 + LEAST(1500, MOD(${elapsedSeconds}, 1800))
    WHEN ${focusSessions.rhythm} = '50_10' THEN FLOOR(${elapsedSeconds} / 3600) * 3000 + LEAST(3000, MOD(${elapsedSeconds}, 3600))
    ELSE ${elapsedSeconds}
  END`;
  await db
    .update(focusSessions)
    .set({
      endedAt: sql`GREATEST(${focusSessions.startedAt}, ${iso}::timestamptz)`,
      endReason: "replaced",
      focusedSeconds: sql`GREATEST(0, FLOOR(${focusedSeconds}))::integer`,
      updatedAt: v.startedAt,
    })
    .where(and(eq(focusSessions.userId, v.userId), isNull(focusSessions.endedAt)));
  await db
    .insert(focusSessions)
    .values({
      id: v.id,
      userId: v.userId,
      spaceId: v.spaceId,
      zoneId: v.zoneId,
      rhythm: v.rhythm,
      startedAt: v.startedAt,
      lastConfirmedAt: v.startedAt,
      createdAt: v.startedAt,
      updatedAt: v.startedAt,
    })
    .onConflictDoNothing({ target: focusSessions.id });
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
): Promise<void> {
  const iso = v.endedAt.toISOString();
  await db
    .update(focusSessions)
    .set({
      endedAt: sql`GREATEST(${focusSessions.startedAt}, ${iso}::timestamptz)`,
      endReason: v.endReason,
      focusedSeconds: Math.max(0, Math.floor(v.focusedSeconds)),
      updatedAt: v.endedAt,
    })
    .where(and(eq(focusSessions.id, v.id), isNull(focusSessions.endedAt)));
}

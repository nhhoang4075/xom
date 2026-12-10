import type { FocusEndReason, Rhythm } from "@xom/core/rules/focus";
import { schema } from "@xom/db";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { focusSessions } = schema;

type Writer = Pick<Deps["db"], "insert" | "update">;

export async function closeStaleFocusSessions(deps: Pick<Deps, "db">): Promise<number> {
  const rows = await deps.db
    .update(focusSessions)
    .set({
      endedAt: sql`GREATEST(${focusSessions.startedAt}, ${focusSessions.lastConfirmedAt})`,
      endReason: "disconnected",
      focusedSeconds: sql`GREATEST(0, FLOOR(EXTRACT(EPOCH FROM GREATEST(${focusSessions.startedAt}, ${focusSessions.lastConfirmedAt}) - ${focusSessions.startedAt})))::integer`,
      updatedAt: new Date(),
    })
    .where(isNull(focusSessions.endedAt))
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
  await db
    .update(focusSessions)
    .set({
      endedAt: sql`GREATEST(${focusSessions.startedAt}, ${iso}::timestamptz)`,
      endReason: "replaced",
      focusedSeconds: sql`GREATEST(0, FLOOR(EXTRACT(EPOCH FROM GREATEST(${focusSessions.startedAt}, ${iso}::timestamptz) - ${focusSessions.startedAt})))::integer`,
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

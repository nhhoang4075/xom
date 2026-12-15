import { dayIndex, dayStart, MINUTE_MS } from "@xom/core/rules/time";
import { type Db, type DbOrTx, schema } from "@xom/db";
import type { NpcLine } from "@xom/protocol";
import { and, asc, count, eq, gt, isNull, lte, sql } from "drizzle-orm";
import { effectiveSpaceTimezone } from "#src/spaces/space-timezone.ts";
import { requireNpcMember } from "./npc-member.ts";

const { npcTurns } = schema;
const MEMBER_LIMIT = 20;
const SPACE_LIMIT = 200;
const RESERVATION_MS = 2 * MINUTE_MS;

export function createNpcHistory(db: Db, npcKey: string, clock = Date.now) {
  async function expire() {
    await db
      .delete(npcTurns)
      .where(and(eq(npcTurns.npcKey, npcKey), lte(npcTurns.expiresAt, new Date(clock()))));
  }

  async function open(spaceId: string, userId: string) {
    const space = await requireNpcMember(db, spaceId, userId);
    const now = clock();
    const timezone = effectiveSpaceTimezone(space, now) ?? "UTC";
    const resetAt = dayStart(dayIndex(now, timezone) + 1, timezone);
    const current = () => clock() < resetAt;
    const mine = and(eq(npcTurns.spaceId, spaceId), eq(npcTurns.npcKey, npcKey), eq(npcTurns.userId, userId));
    let reservation: string | undefined;

    async function remaining(tx: DbOrTx, at: Date) {
      const [usage] = await tx
        .select({
          space: count(),
          member: sql<number>`count(*) filter (where ${npcTurns.userId} = ${userId})`.mapWith(Number),
        })
        .from(npcTurns)
        .where(and(eq(npcTurns.spaceId, spaceId), eq(npcTurns.npcKey, npcKey), gt(npcTurns.expiresAt, at)));
      if (!usage) throw new Error("Missing NPC usage");
      return Math.max(0, Math.min(MEMBER_LIMIT - usage.member, SPACE_LIMIT - usage.space));
    }

    async function snapshot() {
      return db.transaction(async (tx) => {
        await requireNpcMember(tx, spaceId, userId);
        const empty = { history: [] as NpcLine[], remaining: 0, resetAt };
        if (!current()) return empty;
        const at = new Date(clock());
        const rows = await tx
          .select()
          .from(npcTurns)
          .where(and(mine, gt(npcTurns.expiresAt, at)))
          .orderBy(asc(npcTurns.createdAt), asc(npcTurns.id));
        const history: NpcLine[] = [];
        for (const row of rows) {
          if (row.input !== null && row.answer !== null)
            history.push(
              { id: row.id, role: "user", content: row.input },
              {
                id: row.answerId,
                role: "assistant",
                content: row.answer,
                ...(row.omitFromModel && { omitFromModel: true }),
              },
            );
        }
        const left = await remaining(tx, at);
        return current() ? { history, remaining: left, resetAt } : empty;
      });
    }

    async function reserve() {
      return db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`npc:${npcKey}:${spaceId}`}, 0))`,
        );
        if (reservation || !current()) return false;
        await requireNpcMember(tx, spaceId, userId);
        const at = new Date(clock());
        if (!(await remaining(tx, at)) || !current()) return false;
        const [row] = await tx
          .insert(npcTurns)
          .values({
            npcKey,
            spaceId,
            userId,
            createdAt: at,
            expiresAt: new Date(Math.min(resetAt, at.getTime() + RESERVATION_MS)),
          })
          .returning({ id: npcTurns.id });
        if (!row) throw new Error("Missing NPC reservation");
        reservation = row.id;
        return true;
      });
    }

    async function finish(input: string, answer: string, omitFromModel = false) {
      const id = reservation;
      if (!id || !current()) return;
      const saved = await db.transaction(async (tx) => {
        await tx.execute(
          sql`select pg_advisory_xact_lock(hashtextextended(${`npc:${npcKey}:${spaceId}`}, 0))`,
        );
        await requireNpcMember(tx, spaceId, userId);
        const [row] = await tx
          .update(npcTurns)
          .set({ input, answer, omitFromModel, expiresAt: new Date(resetAt) })
          .where(
            and(mine, eq(npcTurns.id, id), isNull(npcTurns.input), gt(npcTurns.expiresAt, new Date(clock()))),
          )
          .returning({ id: npcTurns.id });
        return row;
      });
      if (reservation === id) reservation = undefined;
      if (saved && current()) return snapshot();
    }

    async function release() {
      const id = reservation;
      if (!id) return;
      await db.delete(npcTurns).where(and(mine, eq(npcTurns.id, id), isNull(npcTurns.input)));
      if (reservation === id) reservation = undefined;
    }

    return { snapshot, reserve, finish, release, current };
  }

  return { open, expire };
}

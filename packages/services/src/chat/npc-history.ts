import { dayIndex, dayStart, MINUTE_MS } from "@xom/core/rules/time";
import { type Db, type DbOrTx, schema } from "@xom/db";
import type { NpcEventData, NpcLine } from "@xom/protocol";
import { and, asc, count, eq, gt, isNull, lte, sql } from "drizzle-orm";
import { effectiveSpaceTimezone } from "#src/spaces/space-timezone.ts";
import { requireNpcMember } from "./npc-member.ts";

const { npcEvents, npcTurns } = schema;
const MEMBER_LIMIT = 20;
const SPACE_LIMIT = 200;
const RESERVATION_MS = 2 * MINUTE_MS;

type ResultEvent = Extract<NpcEventData, { kind: "table_tennis_result" }>;

const REACTIONS = {
  playerWinClose: [
    "Sát nút quá! Cậu đánh hay thật, ván sau tớ phải gỡ lại mới được.",
    "Hú hồn, suýt nữa thì tớ thắng. Đấu lại không cậu?",
  ],
  playerWinBig: [
    "Chịu thua, cậu chơi đỉnh thật! Ván sau tớ không nhường đâu nhé.",
    "Cậu đánh đã ghê, tớ hơi mỏi tay rồi đó. Cho tớ gỡ lại một ván nhé?",
  ],
  npcWinClose: [
    "Suýt nữa thì thua, cậu đánh khá lắm đó. Đấu lại không?",
    "Ván này căng thật, tớ may thôi. Cậu thử lại đi, chắc thắng đó.",
  ],
  npcWinBig: [
    "Hì, hôm nay tớ may đó. Cậu muốn gỡ lại thì tớ đợi ở bàn nhé.",
    "Ván này tớ nhỉnh hơn một chút, nhưng cậu đánh tiến bộ rồi đó.",
  ],
} as const;

export function npcReaction(data: ResultEvent, random: () => number = Math.random) {
  const playerWon = data.playerScore > data.npcScore;
  const close = Math.abs(data.playerScore - data.npcScore) <= 2;
  const key = `${playerWon ? "playerWin" : "npcWin"}${close ? "Close" : "Big"}` as keyof typeof REACTIONS;
  const lines = REACTIONS[key];
  return lines[Math.min(lines.length - 1, Math.floor(random() * lines.length))] ?? lines[0];
}

export function npcEventText(data: ResultEvent) {
  const outcome = data.playerScore > data.npcScore ? "cậu thắng" : "Mây thắng";
  return `Vừa chơi bóng bàn · ${data.playerScore}–${data.npcScore}, ${outcome}`;
}

export function createNpcHistory(db: Db, npcKey: string, clock = Date.now) {
  async function expire() {
    const at = new Date(clock());
    await db.delete(npcTurns).where(and(eq(npcTurns.npcKey, npcKey), lte(npcTurns.expiresAt, at)));
    await db.delete(npcEvents).where(and(eq(npcEvents.npcKey, npcKey), lte(npcEvents.expiresAt, at)));
  }

  async function record(spaceId: string, userId: string, data: ResultEvent, random = Math.random) {
    const space = await requireNpcMember(db, spaceId, userId);
    const now = clock();
    const timezone = effectiveSpaceTimezone(space, now) ?? "UTC";
    const expiresAt = new Date(dayStart(dayIndex(now, timezone) + 1, timezone));
    const base = { npcKey, spaceId, userId, expiresAt };
    const say: NpcEventData = { kind: "npc_say", text: npcReaction(data, random) };
    await db.insert(npcEvents).values([
      { ...base, kind: data.kind, data, createdAt: new Date(now) },
      { ...base, kind: say.kind, data: say, createdAt: new Date(now + 1) },
    ]);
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
        const events = await tx
          .select()
          .from(npcEvents)
          .where(
            and(
              eq(npcEvents.spaceId, spaceId),
              eq(npcEvents.npcKey, npcKey),
              eq(npcEvents.userId, userId),
              gt(npcEvents.expiresAt, at),
            ),
          );
        const entries: { at: number; lines: NpcLine[] }[] = [];
        for (const row of rows) {
          if (row.input !== null && row.answer !== null)
            entries.push({
              at: row.createdAt.getTime(),
              lines: [
                { id: row.id, role: "user", content: row.input },
                {
                  id: row.answerId,
                  role: "assistant",
                  content: row.answer,
                  ...(row.omitFromModel && { omitFromModel: true }),
                },
              ],
            });
        }
        for (const row of events)
          entries.push({
            at: row.createdAt.getTime(),
            lines: [
              row.data.kind === "npc_say"
                ? { id: row.id, role: "assistant", content: row.data.text }
                : { id: row.id, role: "event", content: npcEventText(row.data) },
            ],
          });
        entries.sort((x, y) => x.at - y.at);
        const history = entries.flatMap((entry) => entry.lines);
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

  return { open, expire, record };
}

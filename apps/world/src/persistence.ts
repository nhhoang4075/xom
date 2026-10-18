/**
 * Writes the tables spec/03 §5 gives to world (`zone_visits`, `chat_messages`) from SpaceSim facts.
 * The tick never awaits the DB: facts are queued and flushed in batches on a timer (and on shutdown / dispose).
 */
import type { SimFact } from "@xom/core/sim";
import { type Db, schema } from "@xom/db";
import type { ServerMessage } from "@xom/protocol/realtime";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";

const { zoneVisits, chatMessages } = schema;

type ChatMessage = Extract<ServerMessage, { type: "chat:message" }>["chatMessage"];

export interface QueuedFact {
  spaceId: string;
  fact: SimFact;
}

export interface Logger {
  info(msg: string, extra?: unknown): void;
  warn(msg: string, extra?: unknown): void;
  error(msg: string, extra?: unknown): void;
}

export const consoleLogger: Logger = {
  info: (m, e) => console.log(`[world] ${m}`, e ?? ""),
  warn: (m, e) => console.warn(`[world] ${m}`, e ?? ""),
  error: (m, e) => console.error(`[world] ${m}`, e ?? ""),
};

/** Backlog cap if the DB stays down: past it the oldest facts are dropped (and logged) instead of exhausting memory. */
export const MAX_PENDING_FACTS = 50_000;

/** Postgres integrity violation (SQLSTATE class 23): retrying the same row can never succeed. */
function isIntegrityError(err: unknown): boolean {
  const e = err as { code?: unknown; errno?: unknown; cause?: unknown } | null;
  const cands = [e?.code, e?.errno, (e?.cause as { code?: unknown } | undefined)?.code];
  return cands.some((c) => typeof c === "string" && /^23\d{3}$/.test(c));
}

export class FactWriter {
  private queue: QueuedFact[] = [];
  private running: Promise<void> = Promise.resolve();

  constructor(
    private readonly db: Db,
    private readonly newId: () => string,
    private readonly log: Logger,
  ) {}

  get pending(): number {
    return this.queue.length;
  }

  enqueue(items: readonly QueuedFact[]): void {
    if (items.length === 0) return;
    this.queue.push(...items);
    if (this.queue.length > MAX_PENDING_FACTS) {
      const drop = this.queue.length - MAX_PENDING_FACTS;
      this.queue.splice(0, drop);
      this.log.error(`fact backlog over ${MAX_PENDING_FACTS}, dropped ${drop} oldest facts`);
    }
  }

  /** Resolves when everything queued before the call has been written (or has failed and been re-queued). */
  flush(): Promise<void> {
    this.running = this.running.then(() => this.drain());
    return this.running;
  }

  private async drain(): Promise<void> {
    if (this.queue.length === 0) return;
    const batch = this.queue.splice(0, this.queue.length);
    try {
      await this.writeBatch(batch);
    } catch (err) {
      if (isIntegrityError(err) && batch.length > 1) {
        // One bad row must not block the rest: isolate it.
        for (const item of batch) {
          try {
            await this.writeBatch([item]);
          } catch (e) {
            if (isIntegrityError(e))
              this.log.error(`dropped fact (${item.fact.kind}) that violates a constraint`, e);
            else {
              this.queue.unshift(item);
              this.log.error("fact write failed, will retry", e);
            }
          }
        }
        return;
      }
      if (isIntegrityError(err)) {
        this.log.error("dropped fact that violates a constraint", err);
        return;
      }
      this.queue.unshift(...batch);
      this.log.error("fact batch write failed, will retry", err);
    }
  }

  private async writeBatch(batch: readonly QueuedFact[]): Promise<void> {
    const chatRows: (typeof chatMessages.$inferInsert)[] = [];
    for (const { spaceId, fact } of batch) {
      if (fact.kind === "chat_sent") chatRows.push(this.chatRow(spaceId, fact.chatMessage));
    }
    await this.db.transaction(async (tx) => {
      if (chatRows.length > 0) await tx.insert(chatMessages).values(chatRows).onConflictDoNothing();
      for (const { spaceId, fact } of batch) {
        if (fact.kind === "zone_entered") {
          const at = new Date(fact.t);
          // At most one open visit per (user, space): close whatever is left before opening the new one.
          await tx
            .update(zoneVisits)
            .set({ leftAt: sql`GREATEST(${zoneVisits.enteredAt}, ${at.toISOString()}::timestamptz)` })
            .where(
              and(
                eq(zoneVisits.userId, fact.userId),
                eq(zoneVisits.spaceId, spaceId),
                isNull(zoneVisits.leftAt),
              ),
            );
          await tx.insert(zoneVisits).values({
            id: this.newId(),
            spaceId,
            zoneId: fact.zoneId,
            userId: fact.userId,
            enteredAt: at,
          });
        } else if (fact.kind === "zone_left") {
          await tx
            .update(zoneVisits)
            .set({
              leftAt: sql`GREATEST(${zoneVisits.enteredAt}, ${new Date(fact.t).toISOString()}::timestamptz)`,
            })
            .where(
              and(
                eq(zoneVisits.userId, fact.userId),
                eq(zoneVisits.spaceId, spaceId),
                eq(zoneVisits.zoneId, fact.zoneId),
                isNull(zoneVisits.leftAt),
              ),
            );
        }
      }
    });
  }

  private chatRow(spaceId: string, m: ChatMessage): typeof chatMessages.$inferInsert {
    const base = {
      id: m.chatMessageId,
      channel: m.channel,
      authorId: m.senderId,
      body: m.text,
      fileId: m.fileId,
      createdAt: new Date(m.t),
    } as const;
    if (m.channel === "dm") {
      const other = m.toUserId as string;
      // uuid ordering in Postgres is bytewise, same as lexicographic order of lowercase hex
      const [low, high] = m.senderId < other ? [m.senderId, other] : [other, m.senderId];
      return { ...base, spaceId: null, zoneId: null, dmUserLow: low, dmUserHigh: high };
    }
    return { ...base, spaceId, zoneId: m.channel === "zone" ? m.zoneId : null };
  }
}

/**
 * Startup: spec/06 "World khởi động lại": close every `zone_visits` left open by a crash. There is no heartbeat
 * column, so `left_at` is the restart time (never earlier than `entered_at`).
 * TODO: `focus_sessions` (end_reason = 'disconnected') once world owns focus sessions.
 */
export async function closeStaleZoneVisits(db: Db): Promise<number> {
  const rows = await db
    .update(zoneVisits)
    .set({ leftAt: sql`GREATEST(${zoneVisits.enteredAt}, now())` })
    .where(isNull(zoneVisits.leftAt))
    .returning({ id: zoneVisits.id });
  return rows.length;
}

/** Last 50 zone messages from the past 24 h (spec/04 §8) to seed SpaceSim's `chat:history`. */
export async function loadZoneHistory(
  db: Db,
  spaceId: string,
  zoneId: string,
  now: number,
): Promise<ChatMessage[]> {
  const rows = await db
    .select()
    .from(chatMessages)
    .where(
      and(
        eq(chatMessages.channel, "zone"),
        eq(chatMessages.spaceId, spaceId),
        eq(chatMessages.zoneId, zoneId),
        isNull(chatMessages.deletedAt),
        gt(chatMessages.createdAt, new Date(now - 24 * 3600_000)),
      ),
    )
    .orderBy(desc(chatMessages.createdAt), desc(chatMessages.id))
    .limit(50);
  return rows.reverse().map((r) => ({
    chatMessageId: r.id,
    channel: "zone" as const,
    spaceId: r.spaceId,
    zoneId: r.zoneId,
    senderId: r.authorId,
    toUserId: null,
    text: r.body,
    fileId: r.fileId,
    t: r.createdAt.getTime(),
  }));
}

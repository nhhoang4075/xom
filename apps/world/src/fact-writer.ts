import type { Db } from "@xom/db";
import { type QueuedFact, writeFactBatch } from "@xom/services";
import type { Logger } from "./logger.ts";

export const MAX_PENDING_FACTS = 50_000;

function isIntegrityError(err: unknown): boolean {
  const e = err as { code?: unknown; errno?: unknown; cause?: unknown } | null;
  const cands = [e?.code, e?.errno, (e?.cause as { code?: unknown } | undefined)?.code];
  return cands.some((c) => typeof c === "string" && /^23\d{3}$/.test(c));
}

export class FactWriter {
  private queue: QueuedFact[] = [];
  private running: Promise<void> = Promise.resolve();
  onWritten: (written: readonly QueuedFact[]) => void | Promise<void> = () => {};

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
    await writeFactBatch({ db: this.db }, this.newId, batch);
    try {
      await this.onWritten(batch);
    } catch (err) {
      this.log.error("after-write hook failed", err);
    }
  }
}

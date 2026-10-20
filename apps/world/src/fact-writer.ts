/**
 * Queue for SpaceSim facts bound for the tables spec/03 §5 gives to world (`zone_visits`, `chat_messages`); the SQL lives in `@xom/services`.
 * The tick never awaits the DB: facts are queued and flushed in batches on a timer (and on shutdown / dispose).
 */
import type { Db } from "@xom/db";
import { type QueuedFact, writeFactBatch } from "@xom/services";
import type { Logger } from "./logger.ts";

/** Hằng số: số fact tối đa được giữ trong hàng đợi khi DB hỏng; vượt thì bỏ fact cũ nhất (và ghi log) thay vì cạn bộ nhớ. */
export const MAX_PENDING_FACTS = 50_000;

/** Postgres integrity violation (SQLSTATE class 23): retrying the same row can never succeed. */
function isIntegrityError(err: unknown): boolean {
  const e = err as { code?: unknown; errno?: unknown; cause?: unknown } | null;
  const cands = [e?.code, e?.errno, (e?.cause as { code?: unknown } | undefined)?.code];
  return cands.some((c) => typeof c === "string" && /^23\d{3}$/.test(c));
}

/**
 * Hàng đợi ghi fact của `SpaceSim` vào bảng `zone_visits` và `chat_messages`, gom theo lô và xả theo giờ.
 * Tick không bao giờ chờ DB. Lỗi vi phạm ràng buộc thì bỏ fact đó, lỗi khác thì xếp lại để thử lại.
 */
export class FactWriter {
  private queue: QueuedFact[] = [];
  private running: Promise<void> = Promise.resolve();

  constructor(
    private readonly db: Db,
    private readonly newId: () => string,
    private readonly log: Logger,
  ) {}

  /** Số fact đang chờ ghi. */
  get pending(): number {
    return this.queue.length;
  }

  /** Thêm fact vào hàng đợi; vượt `MAX_PENDING_FACTS` thì bỏ các fact cũ nhất. */
  enqueue(items: readonly QueuedFact[]): void {
    if (items.length === 0) return;
    this.queue.push(...items);
    if (this.queue.length > MAX_PENDING_FACTS) {
      const drop = this.queue.length - MAX_PENDING_FACTS;
      this.queue.splice(0, drop);
      this.log.error(`fact backlog over ${MAX_PENDING_FACTS}, dropped ${drop} oldest facts`);
    }
  }

  /** Ghi hết những gì đã xếp hàng trước lời gọi; resolve khi xong (hoặc đã lỗi và được xếp lại). Các lần xả chạy tuần tự. */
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

  private writeBatch(batch: readonly QueuedFact[]): Promise<void> {
    return writeFactBatch({ db: this.db }, this.newId, batch);
  }
}

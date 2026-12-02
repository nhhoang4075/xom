export const BAKES_PER_FRAME = 2;

export type BakeOutcome = "baked" | "waiting" | "failed";

export class BakeQueue<T> {
  private readonly pending = new Map<string, T>();

  constructor(private readonly perFrame = BAKES_PER_FRAME) {}

  get size(): number {
    return this.pending.size;
  }

  has(key: string): boolean {
    return this.pending.has(key);
  }

  enqueue(key: string, payload: T): void {
    if (!this.pending.has(key)) this.pending.set(key, payload);
  }

  drain(attempt: (key: string, payload: T) => BakeOutcome): string[] {
    const finished: string[] = [];
    let baked = 0;
    for (const [key, payload] of this.pending) {
      if (baked >= this.perFrame) break;
      const outcome = attempt(key, payload);
      if (outcome === "waiting") continue;
      this.pending.delete(key);
      finished.push(key);
      if (outcome === "baked") baked++;
    }
    return finished;
  }
}
